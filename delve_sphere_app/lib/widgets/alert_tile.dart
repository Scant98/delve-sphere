import 'package:flutter/material.dart';
import '../data/models.dart';
import '../theme/app_colors.dart';
import '../theme/app_text_styles.dart';

class AlertTile extends StatelessWidget {
  final AlertItem alert;
  final VoidCallback? onTap;

  const AlertTile({super.key, required this.alert, this.onTap});

  @override
  Widget build(BuildContext context) {
    final color = alert.severity.color;
    return Material(
      color: AppColors.surface,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: AppColors.surfaceBorder),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                margin: const EdgeInsets.only(top: 4),
                width: 8,
                height: 8,
                decoration: BoxDecoration(color: color, shape: BoxShape.circle),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      alert.title,
                      style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 4),
                    Text(alert.site, style: AppTextStyles.bodyMuted),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Icon(alert.domain.icon, size: 14, color: AppColors.signalGrey),
                        const SizedBox(width: 4),
                        Text(alert.domain.label, style: AppTextStyles.caption),
                        const SizedBox(width: 10),
                        const Text('·', style: AppTextStyles.caption),
                        const SizedBox(width: 10),
                        Text(alert.timeAgo, style: AppTextStyles.caption),
                      ],
                    ),
                  ],
                ),
              ),
              if (alert.acknowledged)
                const Icon(Icons.check_circle, size: 18, color: AppColors.signalGrey)
              else
                const Icon(Icons.chevron_right, size: 20, color: AppColors.signalGrey),
            ],
          ),
        ),
      ),
    );
  }
}
