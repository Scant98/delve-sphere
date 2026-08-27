import 'package:flutter/material.dart';
import '../data/models.dart';
import '../theme/app_colors.dart';
import '../theme/app_text_styles.dart';
import 'domain_icon.dart';
import 'status_pill.dart';

class DeviceTile extends StatelessWidget {
  final DeviceItem device;
  final VoidCallback? onTap;

  const DeviceTile({super.key, required this.device, this.onTap});

  @override
  Widget build(BuildContext context) {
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
              DomainIcon(
                domain: device.domain,
                active: device.status != DeviceStatus.offline,
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(device.name, style: AppTextStyles.body.copyWith(
                      fontWeight: FontWeight.w700,
                    )),
                    const SizedBox(height: 3),
                    Text(device.modelCode, style: AppTextStyles.technical),
                    const SizedBox(height: 3),
                    Text(device.meta, style: AppTextStyles.bodyMuted),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              StatusPill(label: device.status.label, color: device.status.color),
            ],
          ),
        ),
      ),
    );
  }
}
