package com.delve.pos.print

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothStatusCodes
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.withTimeoutOrNull
import java.util.UUID

enum class PrintProblem { Permission, BluetoothOff, NotFound, NoPaper, CoverOpen, NotAPrinter, Broken, /** Waited too long to print by itself. */ Old }
class PrintFailure(val problem: PrintProblem) : Exception(problem.name)

data class FoundPrinter(val address: String, val name: String, val rssi: Int)

/** The way to a printer. The app uses [BlePrinterLink]; tests use a fake. */
interface PrinterLink {
    /** [begun] is called right before the first byte of [data] leaves. Throws [PrintFailure]. */
    suspend fun send(address: String, data: ByteArray, begun: suspend () -> Unit)
    fun scan(): Flow<FoundPrinter>
}

/** Bluetooth Low Energy receipt printers (checked with POS-8390). It connects for each slip and lets go, so several devices can share one printer. No pairing. */
@SuppressLint("MissingPermission") // allowed() is asked before every use
class BlePrinterLink(private val context: Context) : PrinterLink {
    private val adapter get() = context.getSystemService(BluetoothManager::class.java)?.adapter

    private fun check() {
        if (!allowed(context)) throw PrintFailure(PrintProblem.Permission)
        if (adapter?.isEnabled != true) throw PrintFailure(PrintProblem.BluetoothOff)
    }

    override fun scan(): Flow<FoundPrinter> = callbackFlow {
        try { check() } catch (e: PrintFailure) { close(e); return@callbackFlow }
        val scanner = adapter?.bluetoothLeScanner
        val cb = object : ScanCallback() {
            override fun onScanResult(type: Int, r: ScanResult) {
                val name = r.scanRecord?.deviceName ?: r.device.name
                val printer = r.scanRecord?.serviceUuids.orEmpty().any { it.uuid in SERVICES } || r.device.bluetoothClass?.deviceClass == IMAGING_PRINTER
                if (printer) trySend(FoundPrinter(r.device.address, name ?: "Printer", r.rssi))
            }
            override fun onScanFailed(code: Int) { close(PrintFailure(PrintProblem.Broken)) }
        }
        scanner?.startScan(null, ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), cb)
        awaitClose { runCatching { scanner?.stopScan(cb) } }
    }

    private sealed interface Ev {
        data class State(val up: Boolean) : Ev
        data object Mtu : Ev
        data class Services(val ok: Boolean) : Ev
        data class Written(val ok: Boolean) : Ev
    }

    private class Talk : BluetoothGattCallback() {
        val events = Channel<Ev>(Channel.UNLIMITED)
        /** What the printer says. Apart from [events]: it may speak before it confirms the question. */
        val said = Channel<ByteArray>(Channel.CONFLATED)
        @Volatile var mtu = 23
        override fun onConnectionStateChange(g: BluetoothGatt, status: Int, state: Int) { events.trySend(Ev.State(state == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS)) }
        override fun onMtuChanged(g: BluetoothGatt, value: Int, status: Int) { if (status == BluetoothGatt.GATT_SUCCESS) mtu = value; events.trySend(Ev.Mtu) }
        override fun onServicesDiscovered(g: BluetoothGatt, status: Int) { events.trySend(Ev.Services(status == BluetoothGatt.GATT_SUCCESS)) }
        override fun onCharacteristicWrite(g: BluetoothGatt, c: BluetoothGattCharacteristic, status: Int) { events.trySend(Ev.Written(status == BluetoothGatt.GATT_SUCCESS)) }
        override fun onDescriptorWrite(g: BluetoothGatt, d: BluetoothGattDescriptor, status: Int) { events.trySend(Ev.Written(status == BluetoothGatt.GATT_SUCCESS)) }
        override fun onCharacteristicChanged(g: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray) { said.trySend(value) }
        @Deprecated("Android 12 and older") override fun onCharacteristicChanged(g: BluetoothGatt, c: BluetoothGattCharacteristic) {
            @Suppress("DEPRECATION") if (Build.VERSION.SDK_INT < 33) said.trySend(c.value ?: ByteArray(0))
        }

        /** The next event of type [T] within [ms]; null when it does not come. Losing the connection ends the wait at once. */
        suspend inline fun <reified T : Ev> next(ms: Long): T? = withTimeoutOrNull(ms) {
            while (true) { val e = events.receive(); if (e is T) return@withTimeoutOrNull e; if (e is Ev.State && !e.up) throw PrintFailure(PrintProblem.Broken) }
            @Suppress("UNREACHABLE_CODE") null
        }
    }

    override suspend fun send(address: String, data: ByteArray, begun: suspend () -> Unit) {
        check()
        val device = adapter?.getRemoteDevice(address) ?: throw PrintFailure(PrintProblem.NotFound)
        val (gatt, talk) = open(device) ?: throw PrintFailure(PrintProblem.NotFound)
        try {
            if (gatt.requestMtu(185)) talk.next<Ev.Mtu>(3_000)
            if (!gatt.discoverServices() || talk.next<Ev.Services>(10_000)?.ok != true) throw PrintFailure(PrintProblem.Broken)
            val write = WRITE.firstNotNullOfOrNull { (s, c) -> gatt.getService(s)?.getCharacteristic(c) } ?: throw PrintFailure(PrintProblem.NotAPrinter)
            ready(gatt, talk, write)
            begun()
            val size = (talk.mtu - 3).coerceIn(20, 180)
            for (i in data.indices step size) put(gatt, talk, write, data.copyOfRange(i, minOf(i + size, data.size)))
            delay(700) // the last bytes leave the printer's memory before we hang up
        } finally {
            gatt.disconnect(); gatt.close()
        }
    }

    /** Android often refuses the first try, so three. Each has its own [Talk]: a late word from a given-up try must not end the next one. */
    private suspend fun open(device: BluetoothDevice): Pair<BluetoothGatt, Talk>? {
        repeat(3) { n ->
            val talk = Talk()
            val g = device.connectGatt(context, false, talk, BluetoothDevice.TRANSPORT_LE) ?: return null
            var up = false
            try { up = withTimeoutOrNull(8_000) { (talk.events.receive() as? Ev.State)?.up } == true } finally { if (!up) { g.disconnect(); g.close() } }
            if (up) return g to talk
            delay(500L * (n + 1))
        }
        return null
    }

    private suspend fun put(g: BluetoothGatt, talk: Talk, c: BluetoothGattCharacteristic, part: ByteArray) {
        val ok = if (Build.VERSION.SDK_INT >= 33) g.writeCharacteristic(c, part, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == BluetoothStatusCodes.SUCCESS
        else @Suppress("DEPRECATION") { c.writeType = BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT; c.value = part; g.writeCharacteristic(c) }
        if (!ok || talk.next<Ev.Written>(15_000)?.ok != true) throw PrintFailure(PrintProblem.Broken)
    }

    /** Asks for cover and paper (DLE EOT 2 and 4). A printer that does not answer is assumed ready. */
    private suspend fun ready(g: BluetoothGatt, talk: Talk, write: BluetoothGattCharacteristic) {
        val notify = g.getService(SERVICE)?.getCharacteristic(NOTIFY) ?: return
        val switch = notify.getDescriptor(CCC) ?: return
        g.setCharacteristicNotification(notify, true)
        val on = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
        val ok = if (Build.VERSION.SDK_INT >= 33) g.writeDescriptor(switch, on) == BluetoothStatusCodes.SUCCESS
        else @Suppress("DEPRECATION") { switch.value = on; g.writeDescriptor(switch) }
        if (!ok || talk.next<Ev.Written>(3_000)?.ok != true) return
        suspend fun ask(n: Int): Int? { talk.said.tryReceive(); put(g, talk, write, byteArrayOf(0x10, 0x04, n.toByte())); return withTimeoutOrNull(1_200) { talk.said.receive() }?.firstOrNull()?.toInt()?.and(0xFF) }
        problemOf(ask(2), ask(4))?.let { throw PrintFailure(it) }
    }

    companion object {
        private fun short(id: String) = UUID.fromString("0000$id-0000-1000-8000-00805f9b34fb")
        private val SERVICE = short("18f0"); private val NOTIFY = short("2af0"); private val CCC = short("2902")
        private val ISSC = UUID.fromString("49535343-fe7d-4ae5-8fa9-9fafd205e455")
        private val OTHER = UUID.fromString("e7810a71-73ae-499d-8c15-faa9aef0c3f2")
        private val WRITE = listOf(SERVICE to short("2af1"), ISSC to UUID.fromString("49535343-8841-43f4-a8d4-ecbe34729bb3"), OTHER to UUID.fromString("bef8d6c9-9c21-4c9e-b632-bd58c1009f9f"))
        private val SERVICES = setOf(SERVICE, ISSC, OTHER)
        private const val IMAGING_PRINTER = 0x0680

        /** The two status bytes: both have bit 1 and bit 4 set and bits 0 and 7 clear, otherwise it is not an answer. */
        fun problemOf(offline: Int?, paper: Int?): PrintProblem? {
            fun Int?.has(mask: Int) = this != null && this and 0x93 == 0x12 && this and mask != 0
            return when { offline.has(0x04) -> PrintProblem.CoverOpen; offline.has(0x20) || paper.has(0x60) -> PrintProblem.NoPaper; else -> null }
        }

        val permissions: List<String> = if (Build.VERSION.SDK_INT >= 31) listOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT) else listOf(Manifest.permission.ACCESS_FINE_LOCATION)
        fun allowed(context: Context) = permissions.all { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }
    }
}
