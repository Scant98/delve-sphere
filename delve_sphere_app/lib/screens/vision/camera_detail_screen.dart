import 'package:flutter/material.dart';
import '../../data/models.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../../widgets/status_pill.dart';

class CameraDetailScreen extends StatefulWidget {
  final CameraItem camera;
  const CameraDetailScreen({super.key, required this.camera});

  @override
  State<CameraDetailScreen> createState() => _CameraDetailScreenState();
}

class _CameraDetailScreenState extends State<CameraDetailScreen> {
  bool _recording = true;

  @override
  void initState() {
    super.initState();
    _recording = widget.camera.isRecording;
  }

  @override
  Widget build(BuildContext context) {
    final camera = widget.camera;
    final live = camera.isLive && camera.status != DeviceStatus.offline;

    return Scaffold(
      backgroundColor: AppColors.abyss,
      appBar: AppBar(title: Text(camera.name)),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          AspectRatio(
            aspectRatio: 16 / 10,
            child: Container(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: AppColors.surfaceBorder),
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [
                    AppColors.deepCurrent.withValues(alpha: live ? 0.55 : 0.2),
                    AppColors.abyss,
                  ],
                ),
              ),
              child: Stack(
                children: [
                  Center(
                    child: Icon(
                      live ? Icons.videocam_outlined : Icons.videocam_off_outlined,
                      size: 52,
                      color: AppColors.textSecondary.withValues(alpha: 0.5),
                    ),
                  ),
                  Positioned(
                    top: 14,
                    left: 14,
                    child: live
                        ? const StatusPill(label: 'LIVE', color: AppColors.statusCritical)
                        : StatusPill(label: camera.status.label, color: camera.status.color, withDot: false),
                  ),
                  if (!live)
                    const Positioned(
                      bottom: 14,
                      left: 14,
                      right: 14,
                      child: Text(
                        'Feed unavailable — last seen 4m ago.',
                        style: AppTextStyles.bodyMuted,
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 18),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [
              _ControlButton(
                icon: Icons.camera_alt_outlined,
                label: 'Snapshot',
                onTap: live ? () {} : null,
              ),
              _ControlButton(
                icon: _recording ? Icons.stop_circle_outlined : Icons.fiber_manual_record,
                label: _recording ? 'Stop rec.' : 'Record',
                active: _recording,
                onTap: live ? () => setState(() => _recording = !_recording) : null,
              ),
              _ControlButton(
                icon: Icons.mic_outlined,
                label: 'Talk',
                onTap: live ? () {} : null,
              ),
              _ControlButton(
                icon: Icons.open_with,
                label: 'PTZ',
                onTap: live ? () {} : null,
              ),
            ],
          ),
          const SizedBox(height: 28),
          const Text('Details', style: AppTextStyles.title),
          const SizedBox(height: 12),
          _InfoRow(label: 'Site', value: camera.site),
          _InfoRow(label: 'Status', value: camera.status.label),
          _InfoRow(label: 'Stream', value: live ? 'RTSP · 1080p · 25fps' : 'Not streaming'),
          const _InfoRow(label: 'Retention', value: '14 days, cloud + edge'),
          const SizedBox(height: 28),
          const Text('Recent events', style: AppTextStyles.title),
          const SizedBox(height: 12),
          const _EventRow(time: '09:41', text: 'Motion detected — north approach'),
          const _EventRow(time: '08:02', text: 'Camera health check passed'),
          const _EventRow(time: 'Yesterday', text: 'Firmware updated to 4.2.1'),
        ],
      ),
    );
  }
}

class _ControlButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool active;
  final VoidCallback? onTap;

  const _ControlButton({
    required this.icon,
    required this.label,
    this.active = false,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final disabled = onTap == null;
    final color = disabled
        ? AppColors.signalGrey.withValues(alpha: 0.4)
        : (active ? AppColors.statusCritical : AppColors.delveTeal);
    return Column(
      children: [
        InkWell(
          onTap: onTap,
          customBorder: const CircleBorder(),
          child: Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: color.withValues(alpha: 0.14),
              border: Border.all(color: color.withValues(alpha: 0.5)),
            ),
            child: Icon(icon, color: color),
          ),
        ),
        const SizedBox(height: 6),
        Text(label, style: AppTextStyles.caption),
      ],
    );
  }
}

class _InfoRow extends StatelessWidget {
  final String label;
  final String value;
  const _InfoRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: AppTextStyles.bodyMuted),
          Text(value, style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}

class _EventRow extends StatelessWidget {
  final String time;
  final String text;
  const _EventRow({required this.time, required this.text});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 70, child: Text(time, style: AppTextStyles.caption)),
          Expanded(child: Text(text, style: AppTextStyles.body)),
        ],
      ),
    );
  }
}
