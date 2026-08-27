import 'package:flutter/material.dart';
import '../data/mock_data.dart';
import '../data/models.dart';
import '../theme/app_colors.dart';
import '../theme/app_text_styles.dart';
import 'status_pill.dart';

class PosTerminalTile extends StatelessWidget {
  final PosTerminal terminal;
  final VoidCallback? onTap;

  const PosTerminalTile({super.key, required this.terminal, this.onTap});

  @override
  Widget build(BuildContext context) {
    final active = terminal.status != DeviceStatus.offline && terminal.status != DeviceStatus.critical;
    final ringColor = active ? AppColors.delveTeal : AppColors.deepCurrent;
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
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: ringColor.withValues(alpha: 0.12),
                  border: Border.all(color: ringColor.withValues(alpha: 0.5)),
                ),
                child: Icon(terminal.vertical.icon, size: 20, color: ringColor),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            terminal.name,
                            style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w700),
                          ),
                        ),
                        StatusPill(label: terminal.status.label, color: terminal.status.color),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        Icon(terminal.formFactor.icon, size: 13, color: AppColors.signalGrey),
                        const SizedBox(width: 4),
                        Text('${terminal.formFactor.label} · ${terminal.vertical.label}', style: AppTextStyles.caption),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${terminal.transactionsToday} sales today · ${MockData.formatMoney(terminal.todaySales, terminal.currency)}',
                      style: AppTextStyles.bodyMuted,
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              const Icon(Icons.chevron_right, size: 20, color: AppColors.signalGrey),
            ],
          ),
        ),
      ),
    );
  }
}
