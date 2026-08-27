import 'package:flutter/material.dart';
import '../../data/mock_data.dart';
import '../../data/models.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../../widgets/status_pill.dart';
import 'site_detail_screen.dart';

class SitesScreen extends StatelessWidget {
  const SitesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.abyss,
      appBar: AppBar(title: const Text('Sites')),
      body: ListView.separated(
        padding: const EdgeInsets.all(20),
        itemCount: MockData.sites.length,
        separatorBuilder: (_, __) => const SizedBox(height: 12),
        itemBuilder: (context, i) {
          final site = MockData.sites[i];
          return _SiteCard(site: site);
        },
      ),
    );
  }
}

class _SiteCard extends StatelessWidget {
  final Site site;
  const _SiteCard({required this.site});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.surface,
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute(builder: (_) => SiteDetailScreen(site: site)),
        ),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: AppColors.surfaceBorder),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(site.name, style: AppTextStyles.title),
                        const SizedBox(height: 3),
                        Text(site.location, style: AppTextStyles.bodyMuted),
                      ],
                    ),
                  ),
                  StatusPill(label: site.status.label, color: site.status.color),
                ],
              ),
              const SizedBox(height: 16),
              const Divider(),
              const SizedBox(height: 12),
              Row(
                children: [
                  _MetaChip(icon: Icons.hub_outlined, text: '${site.deviceCount} devices'),
                  const SizedBox(width: 16),
                  _MetaChip(
                    icon: Icons.warning_amber_rounded,
                    text: '${site.activeAlerts} alerts',
                    color: site.activeAlerts > 0 ? AppColors.statusWarn : AppColors.signalGrey,
                  ),
                  const Spacer(),
                  Text(site.serviceTier, style: AppTextStyles.caption.copyWith(color: AppColors.delveTeal)),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MetaChip extends StatelessWidget {
  final IconData icon;
  final String text;
  final Color color;

  const _MetaChip({required this.icon, required this.text, this.color = AppColors.signalGrey});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14, color: color),
        const SizedBox(width: 5),
        Text(text, style: AppTextStyles.caption.copyWith(color: color)),
      ],
    );
  }
}
