import 'package:flutter/material.dart';
import '../theme/app_colors.dart';

/// The DELVE "Sonar" motif — concentric rings around a single signal point,
/// expressing depth, discovery and intelligence radiating outward.
/// Brand book, "10 · Visual Identity — Design language": appears on covers,
/// section dividers and app launch screens.
class SonarMark extends StatefulWidget {
  final double size;
  final bool animate;
  final Widget? center;

  const SonarMark({
    super.key,
    this.size = 160,
    this.animate = true,
    this.center,
  });

  @override
  State<SonarMark> createState() => _SonarMarkState();
}

class _SonarMarkState extends State<SonarMark>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 3),
    );
    if (widget.animate) {
      _controller.repeat();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: widget.size,
      height: widget.size,
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, child) {
          return CustomPaint(
            painter: _SonarPainter(progress: _controller.value),
            child: Center(
              child: widget.center ??
                  Container(
                    width: widget.size * 0.16,
                    height: widget.size * 0.16,
                    decoration: const BoxDecoration(
                      color: AppColors.delveTeal,
                      shape: BoxShape.circle,
                    ),
                  ),
            ),
          );
        },
      ),
    );
  }
}

class _SonarPainter extends CustomPainter {
  final double progress;
  _SonarPainter({required this.progress});

  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    final maxRadius = size.shortestSide / 2;

    final ringPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.4
      ..color = AppColors.delveTeal.withValues(alpha: 0.35);

    // Static reference rings.
    for (final fraction in [0.4, 0.65, 0.9]) {
      canvas.drawCircle(center, maxRadius * fraction, ringPaint);
    }

    // One expanding pulse ring driven by the animation.
    final pulseRadius = maxRadius * (0.2 + progress * 0.8);
    final pulseOpacity = (1 - progress).clamp(0.0, 1.0).toDouble();
    final pulsePaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.6
      ..color = AppColors.delveTeal.withValues(alpha: pulseOpacity * 0.6);
    canvas.drawCircle(center, pulseRadius, pulsePaint);
  }

  @override
  bool shouldRepaint(covariant _SonarPainter oldDelegate) =>
      oldDelegate.progress != progress;
}
