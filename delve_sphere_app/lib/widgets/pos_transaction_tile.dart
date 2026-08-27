import 'package:flutter/material.dart';
import '../data/mock_data.dart';
import '../data/models.dart';
import '../theme/app_colors.dart';
import '../theme/app_text_styles.dart';

class PosTransactionTile extends StatelessWidget {
  final PosTransaction transaction;

  const PosTransactionTile({super.key, required this.transaction});

  @override
  Widget build(BuildContext context) {
    final tx = transaction;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.surfaceBorder),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(tx.method.icon, size: 18, color: AppColors.delveTeal),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        '${tx.terminalName} · ${tx.reference}',
                        style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w700),
                      ),
                    ),
                    Text(
                      MockData.formatMoney(tx.total, tx.currency),
                      style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w700, color: AppColors.delveTeal),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(tx.site, style: AppTextStyles.bodyMuted),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Icon(tx.vertical.icon, size: 14, color: AppColors.signalGrey),
                    const SizedBox(width: 4),
                    Text('${tx.itemCount} items', style: AppTextStyles.caption),
                    const SizedBox(width: 10),
                    const Text('·', style: AppTextStyles.caption),
                    const SizedBox(width: 10),
                    Text(tx.method.label, style: AppTextStyles.caption),
                    const SizedBox(width: 10),
                    const Text('·', style: AppTextStyles.caption),
                    const SizedBox(width: 10),
                    Text(tx.timeAgo, style: AppTextStyles.caption),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
