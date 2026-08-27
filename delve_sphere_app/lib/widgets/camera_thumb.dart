import 'package:flutter/material.dart';
import '../data/models.dart';
import '../theme/app_colors.dart';
import '../theme/app_text_styles.dart';
import 'status_pill.dart';

/// A live-feed placeholder tile. The real feed (RTSP/WebRTC via DELVE
/// Sphere) is out of scope for this UI-only pass — this renders the chrome
/// a real player will sit inside.
class CameraThumb extends StatelessWidget {
  final CameraItem camera;
  final VoidCallback? onTap;

  const CameraThumb({super.key, required this.camera, this.onTap});

  @override
  Widget build(BuildContext context) {
    final live = camera.isLive && camera.status != DeviceStatus.offline;

    return Material(
      color: AppColors.abyss,
      borderRadius: BorderRadius.circular(16),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Stack(
          fit: StackFit.expand,
          children: [
            Container(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [
                    AppColors.deepCurrent.withValues(alpha: live ? 0.55 : 0.2),
                    AppColors.abyss,
                  ],
                ),
                border: Border.all(color: AppColors.surfaceBorder),
                borderRadius: BorderRadius.circular(16),
              ),
            ),
            Center(
              child: Icon(
                live ? Icons.videocam_outlined : Icons.videocam_off_outlined,
                size: 28,
                color: live ? AppColors.textSecondary.withValues(alpha: 0.5) : AppColors.signalGrey,
              ),
            ),
            Positioned(
              top: 8,
              left: 8,
              child: live
                  ? const StatusPill(label: 'LIVE', color: AppColors.statusCritical)
                  : StatusPill(label: camera.status.label, color: camera.status.color, withDot: false),
            ),
            if (camera.isRecording && live)
              const Positioned(
                top: 8,
                right: 8,
                child: Icon(Icons.fiber_manual_record, size: 12, color: AppColors.statusCritical),
              ),
            Positioned(
              left: 10,
              right: 10,
              bottom: 8,
              child: Text(
                camera.name,
                style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w700),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
