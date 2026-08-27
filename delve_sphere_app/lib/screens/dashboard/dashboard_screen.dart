import 'package:flutter/material.dart';
import '../../data/mock_data.dart';
import '../../data/models.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../../widgets/alert_tile.dart';
import '../../widgets/domain_icon.dart';
import '../../widgets/section_header.dart';
import '../../widgets/stat_card.dart';
import '../alerts/alerts_screen.dart';
import '../pos/pos_screen.dart';
import '../sites/site_detail_screen.dart';
import '../vision/vision_screen.dart';

class DashboardScreen extends StatelessWidget {
  const DashboardScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final topAlerts = MockData.alerts.take(3).toList();

    return Scaffold(
      backgroundColor: AppColors.abyss,
      body: SafeArea(
        child: CustomScrollView(
          slivers: [
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Good morning', style: AppTextStyles.bodyMuted),
                        const SizedBox(height: 2),
                        Text('4 sites · East Africa', style: AppTextStyles.headline.copyWith(fontSize: 22)),
                      ],
                    ),
                    Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: AppColors.surface,
                        border: Border.all(color: AppColors.surfaceBorder),
                      ),
                      child: const Icon(Icons.notifications_none, color: AppColors.textPrimary),
                    ),
                  ],
                ),
              ),
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
              sliver: SliverGrid(
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 2,
                  mainAxisSpacing: 12,
                  crossAxisSpacing: 12,
                  childAspectRatio: 1.55,
                ),
                delegate: SliverChildListDelegate([
                  StatCard(
                    value: '${MockData.totalDevices}',
                    label: 'Devices under management',
                    icon: Icons.hub_outlined,
                  ),
                  StatCard(
                    value: '${MockData.totalActiveAlerts}',
                    label: 'Active alerts',
                    icon: Icons.warning_amber_rounded,
                    accent: AppColors.statusWarn,
                  ),
                  StatCard(
                    value: '${MockData.sites.length - MockData.sitesNeedingAttention}',
                    label: 'Sites fully healthy',
                    icon: Icons.verified_outlined,
                  ),
                  const StatCard(
                    value: '99.4%',
                    label: 'Network uptime, 30d',
                    icon: Icons.show_chart,
                  ),
                  StatCard(
                    value: '${MockData.posTransactionsToday}',
                    label: 'POS sales today',
                    icon: Icons.point_of_sale_outlined,
                  ),
                ]),
              ),
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 28, 20, 0),
              sliver: SliverToBoxAdapter(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const SectionHeader(title: 'Quick actions'),
                    const SizedBox(height: 12),
                    SizedBox(
                      height: 92,
                      child: ListView(
                        scrollDirection: Axis.horizontal,
                        children: [
                          _QuickAction(
                            domain: SolutionDomain.vision,
                            label: 'View cameras',
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute(builder: (_) => const VisionScreen()),
                            ),
                          ),
                          const SizedBox(width: 12),
                          _QuickAction(
                            domain: SolutionDomain.access,
                            label: 'Access control',
                            onTap: () {},
                          ),
                          const SizedBox(width: 12),
                          _QuickAction(
                            domain: SolutionDomain.network,
                            label: 'Network health',
                            onTap: () {},
                          ),
                          const SizedBox(width: 12),
                          _QuickAction(
                            domain: SolutionDomain.iot,
                            label: 'IoT sensors',
                            onTap: () {},
                          ),
                          const SizedBox(width: 12),
                          _QuickAction(
                            domain: SolutionDomain.pos,
                            label: 'Open POS',
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute(builder: (_) => const PosScreen()),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 28, 20, 0),
              sliver: SliverToBoxAdapter(
                child: SectionHeader(
                  title: 'Live alerts',
                  actionLabel: 'View all',
                  onAction: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const AlertsScreen()),
                  ),
                ),
              ),
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              sliver: SliverList(
                delegate: SliverChildBuilderDelegate(
                  (context, i) {
                    if (i.isOdd) return const SizedBox(height: 10);
                    return AlertTile(alert: topAlerts[i ~/ 2]);
                  },
                  childCount: topAlerts.isEmpty ? 0 : topAlerts.length * 2 - 1,
                ),
              ),
            ),
            const SliverPadding(
              padding: EdgeInsets.fromLTRB(20, 28, 20, 0),
              sliver: SliverToBoxAdapter(
                child: SectionHeader(title: 'Your sites'),
              ),
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
              sliver: SliverList(
                delegate: SliverChildBuilderDelegate(
                  (context, i) {
                    if (i.isOdd) return const SizedBox(height: 10);
                    final site = MockData.sites[i ~/ 2];
                    return _SiteRow(
                      site: site,
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => SiteDetailScreen(site: site)),
                      ),
                    );
                  },
                  childCount: MockData.sites.length * 2 - 1,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _QuickAction extends StatelessWidget {
  final SolutionDomain domain;
  final String label;
  final VoidCallback onTap;

  const _QuickAction({required this.domain, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 96,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: AppColors.surfaceBorder),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            DomainIcon(domain: domain, size: 30),
            Text(
              label,
              style: AppTextStyles.caption.copyWith(color: AppColors.textPrimary),
              maxLines: 2,
            ),
          ],
        ),
      ),
    );
  }
}

class _SiteRow extends StatelessWidget {
  final Site site;
  final VoidCallback onTap;

  const _SiteRow({required this.site, required this.onTap});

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
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: AppColors.deepCurrent.withValues(alpha: 0.4),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: const Icon(Icons.apartment, color: AppColors.textPrimary, size: 22),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(site.name, style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 3),
                    Text(site.location, style: AppTextStyles.bodyMuted),
                  ],
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Container(
                    width: 10,
                    height: 10,
                    decoration: BoxDecoration(color: site.status.color, shape: BoxShape.circle),
                  ),
                  const SizedBox(height: 6),
                  Text('${site.deviceCount} devices', style: AppTextStyles.caption),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
