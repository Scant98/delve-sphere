import 'package:flutter/material.dart';
import '../../data/mock_data.dart';
import '../../data/models.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../../widgets/alert_tile.dart';

class AlertsScreen extends StatefulWidget {
  const AlertsScreen({super.key});

  @override
  State<AlertsScreen> createState() => _AlertsScreenState();
}

class _AlertsScreenState extends State<AlertsScreen> {
  AlertSeverity? _filter;

  @override
  Widget build(BuildContext context) {
    final alerts = _filter == null
        ? MockData.alerts
        : MockData.alerts.where((a) => a.severity == _filter).toList();

    return Scaffold(
      backgroundColor: AppColors.abyss,
      appBar: AppBar(title: const Text('Alerts')),
      body: Column(
        children: [
          SizedBox(
            height: 44,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 20),
              children: [
                _FilterChip(label: 'All', selected: _filter == null, onTap: () => setState(() => _filter = null)),
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'Critical',
                  color: AppColors.statusCritical,
                  selected: _filter == AlertSeverity.critical,
                  onTap: () => setState(() => _filter = AlertSeverity.critical),
                ),
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'Warning',
                  color: AppColors.statusWarn,
                  selected: _filter == AlertSeverity.warning,
                  onTap: () => setState(() => _filter = AlertSeverity.warning),
                ),
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'Info',
                  color: AppColors.delveTeal,
                  selected: _filter == AlertSeverity.info,
                  onTap: () => setState(() => _filter = AlertSeverity.info),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Expanded(
            child: alerts.isEmpty
                ? const Center(
                    child: Text('No alerts in this view.', style: AppTextStyles.bodyMuted),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
                    itemCount: alerts.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (context, i) => AlertTile(alert: alerts[i]),
                  ),
          ),
        ],
      ),
    );
  }
}

class _FilterChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;
  final Color color;

  const _FilterChip({
    required this.label,
    required this.selected,
    required this.onTap,
    this.color = AppColors.delveTeal,
  });

  @override
  Widget build(BuildContext context) {
    return ChoiceChip(
      label: Text(label),
      selected: selected,
      onSelected: (_) => onTap(),
      backgroundColor: AppColors.surface,
      selectedColor: color.withValues(alpha: 0.2),
      labelStyle: AppTextStyles.caption.copyWith(
        color: selected ? color : AppColors.textPrimary,
      ),
      side: BorderSide(color: selected ? color : AppColors.surfaceBorder),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
    );
  }
}
