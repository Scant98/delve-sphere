import 'package:flutter/material.dart';
import '../data/models.dart';
import '../theme/app_colors.dart';
import '../theme/app_text_styles.dart';
import 'status_pill.dart';

class DoorTile extends StatefulWidget {
  final DoorItem door;
  const DoorTile({super.key, required this.door});

  @override
  State<DoorTile> createState() => _DoorTileState();
}

class _DoorTileState extends State<DoorTile> {
  late bool _locked = widget.door.isLocked;

  @override
  Widget build(BuildContext context) {
    final door = widget.door;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.surfaceBorder),
      ),
      child: Row(
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: (_locked ? AppColors.delveTeal : AppColors.statusCritical).withValues(alpha: 0.14),
              shape: BoxShape.circle,
            ),
            child: Icon(
              _locked ? Icons.lock_outline : Icons.lock_open_outlined,
              color: _locked ? AppColors.delveTeal : AppColors.statusCritical,
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(door.name, style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w700)),
                    ),
                    StatusPill(label: door.status.label, color: door.status.color),
                  ],
                ),
                const SizedBox(height: 4),
                Text(door.lastEvent, style: AppTextStyles.bodyMuted),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Switch(
            value: !_locked,
            activeThumbColor: AppColors.statusCritical,
            inactiveThumbColor: AppColors.delveTeal,
            onChanged: (unlocked) => setState(() => _locked = !unlocked),
          ),
        ],
      ),
    );
  }
}
