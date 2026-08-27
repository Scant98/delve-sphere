import 'package:flutter/material.dart';
import '../theme/app_colors.dart';
import '../theme/app_text_styles.dart';

class StatCard extends StatelessWidget {
  final String value;
  final String label;
  final IconData icon;
  final Color accent;

  const StatCard({
    super.key,
    required this.value,
    required this.label,
    required this.icon,
    this.accent = AppColors.delveTeal,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.surfaceBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(value, style: AppTextStyles.displayLarge.copyWith(fontSize: 26)),
              Icon(icon, size: 18, color: accent),
            ],
          ),
          const SizedBox(height: 6),
          Text(label, style: AppTextStyles.bodyMuted),
        ],
      ),
    );
  }
}
