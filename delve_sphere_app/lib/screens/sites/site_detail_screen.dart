import 'package:flutter/material.dart';
import '../../data/mock_data.dart';
import '../../data/models.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../../widgets/camera_thumb.dart';
import '../../widgets/device_tile.dart';
import '../../widgets/door_tile.dart';
import '../../widgets/pos_terminal_tile.dart';
import '../../widgets/status_pill.dart';
import '../pos/pos_register_screen.dart';
import '../vision/vision_screen.dart';

class SiteDetailScreen extends StatelessWidget {
  final Site site;
  const SiteDetailScreen({super.key, required this.site});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 5,
      child: Scaffold(
        backgroundColor: AppColors.abyss,
        body: NestedScrollView(
          headerSliverBuilder: (context, inner) => [
            SliverAppBar(
              backgroundColor: AppColors.abyss,
              pinned: true,
              floating: false,
              title: Text(site.name),
              expandedHeight: 130,
              flexibleSpace: FlexibleSpaceBar(
                background: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 70, 20, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.place_outlined, size: 15, color: AppColors.signalGrey),
                          const SizedBox(width: 4),
                          Text(site.location, style: AppTextStyles.bodyMuted),
                          const SizedBox(width: 12),
                          StatusPill(label: site.status.label, color: site.status.color),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Text(
                        '${site.serviceTier} · ${site.deviceCount} managed devices',
                        style: AppTextStyles.caption.copyWith(color: AppColors.delveTeal),
                      ),
                    ],
                  ),
                ),
              ),
              bottom: const TabBar(
                indicatorColor: AppColors.delveTeal,
                labelColor: AppColors.delveTeal,
                unselectedLabelColor: AppColors.signalGrey,
                tabs: [
                  Tab(text: 'Network'),
                  Tab(text: 'Vision'),
                  Tab(text: 'Access'),
                  Tab(text: 'POS'),
                  Tab(text: 'IoT'),
                ],
              ),
            ),
          ],
          body: TabBarView(
            children: [
              const _DeviceList(devices: MockData.networkDevices),
              _VisionTab(site: site),
              _AccessTab(site: site),
              _PosTab(site: site),
              const _DeviceList(devices: MockData.iotDevices),
            ],
          ),
        ),
      ),
    );
  }
}

class _DeviceList extends StatelessWidget {
  final List<DeviceItem> devices;
  const _DeviceList({required this.devices});

  @override
  Widget build(BuildContext context) {
    return ListView.separated(
      padding: const EdgeInsets.all(20),
      itemCount: devices.length,
      separatorBuilder: (_, __) => const SizedBox(height: 10),
      itemBuilder: (context, i) => DeviceTile(device: devices[i]),
    );
  }
}

class _VisionTab extends StatelessWidget {
  final Site site;
  const _VisionTab({required this.site});

  @override
  Widget build(BuildContext context) {
    final cams = MockData.cameras.where((c) => c.site == site.name).toList();
    if (cams.isEmpty) {
      return const _EmptyDomain(message: 'No cameras registered at this site yet.');
    }
    final preview = cams.take(4).toList();
    final rows = (preview.length / 2).ceil();
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        SizedBox(
          height: rows * 130.0 + (rows - 1) * 10,
          child: GridView.builder(
            physics: const NeverScrollableScrollPhysics(),
            shrinkWrap: true,
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              mainAxisSpacing: 10,
              crossAxisSpacing: 10,
              childAspectRatio: 1.5,
            ),
            itemCount: preview.length,
            itemBuilder: (context, i) => CameraThumb(camera: preview[i]),
          ),
        ),
        const SizedBox(height: 16),
        Center(
          child: OutlinedButton(
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const VisionScreen()),
            ),
            child: const Text('Open full Vision console'),
          ),
        ),
      ],
    );
  }
}

class _AccessTab extends StatelessWidget {
  final Site site;
  const _AccessTab({required this.site});

  @override
  Widget build(BuildContext context) {
    final doors = MockData.doors.where((d) => d.site == site.name).toList();
    if (doors.isEmpty) {
      return const _EmptyDomain(message: 'No access points registered at this site yet.');
    }
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        ...doors.map((d) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: DoorTile(door: d),
            )),
      ],
    );
  }
}

class _PosTab extends StatelessWidget {
  final Site site;
  const _PosTab({required this.site});

  @override
  Widget build(BuildContext context) {
    final terminals = MockData.posTerminals.where((t) => t.site == site.name).toList();
    if (terminals.isEmpty) {
      return const _EmptyDomain(message: 'No POS terminals registered at this site yet.');
    }
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        for (final terminal in terminals) ...[
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: PosTerminalTile(
              terminal: terminal,
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => PosRegisterScreen(terminal: terminal)),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class _EmptyDomain extends StatelessWidget {
  final String message;
  const _EmptyDomain({required this.message});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Text(
          message,
          textAlign: TextAlign.center,
          style: AppTextStyles.bodyMuted,
        ),
      ),
    );
  }
}
