import 'package:flutter/material.dart';
import '../data/models.dart';
import '../theme/app_colors.dart';

/// Brand book, "10 · Visual Identity — Iconography": line icons on circular
/// fields, consistent stroke weight, no decorative fills. Teal for active /
/// primary concepts, Deep Current for structural ones.
class DomainIcon extends StatelessWidget {
  final SolutionDomain domain;
  final double size;
  final bool active;

  const DomainIcon({
    super.key,
    required this.domain,
    this.size = 40,
    this.active = true,
  });

  @override
  Widget build(BuildContext context) {
    final ringColor = active ? AppColors.delveTeal : AppColors.deepCurrent;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: ringColor.withValues(alpha: 0.12),
        border: Border.all(color: ringColor.withValues(alpha: 0.5)),
      ),
      child: Icon(domain.icon, size: size * 0.5, color: ringColor),
    );
  }
}
