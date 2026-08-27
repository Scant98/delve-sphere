import 'package:flutter/material.dart';
import '../../data/mock_data.dart';
import '../../data/models.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../../widgets/pos_terminal_tile.dart';
import '../../widgets/pos_transaction_tile.dart';
import '../../widgets/section_header.dart';
import '../../widgets/stat_card.dart';
import 'pos_register_screen.dart';

/// Service overview for DELVE POS — mirrors the Access/Vision service
/// screens: a cross-site rollup up top, then terminals grouped by site.
class PosScreen extends StatelessWidget {
  const PosScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final bySite = <String, List<PosTerminal>>{};
    for (final t in MockData.posTerminals) {
      bySite.putIfAbsent(t.site, () => []).add(t);
    }

    return Scaffold(
      backgroundColor: AppColors.abyss,
      appBar: AppBar(title: const Text('POS')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Row(
            children: [
              Expanded(
                child: StatCard(
                  value: '${MockData.activePosTerminals}',
                  label: 'Terminals online',
                  icon: Icons.point_of_sale_outlined,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: StatCard(
                  value: '${MockData.posTransactionsToday}',
                  label: 'Sales today',
                  icon: Icons.receipt_long_outlined,
                ),
              ),
            ],
          ),
          if (MockData.posTerminalsNeedingAttention > 0) ...[
            const SizedBox(height: 12),
            StatCard(
              value: '${MockData.posTerminalsNeedingAttention}',
              label: 'Terminals need attention',
              icon: Icons.warning_amber_rounded,
              accent: AppColors.statusWarn,
            ),
          ],
          const SizedBox(height: 28),
          const SectionHeader(title: 'Recent sales'),
          const SizedBox(height: 12),
          for (final tx in MockData.posTransactions.take(4)) ...[
            PosTransactionTile(transaction: tx),
            const SizedBox(height: 10),
          ],
          const SizedBox(height: 18),
          for (final entry in bySite.entries) ...[
            Text(entry.key, style: AppTextStyles.overline),
            const SizedBox(height: 10),
            for (final terminal in entry.value) ...[
              PosTerminalTile(
                terminal: terminal,
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => PosRegisterScreen(terminal: terminal)),
                ),
              ),
              const SizedBox(height: 10),
            ],
            const SizedBox(height: 12),
          ],
        ],
      ),
    );
  }
}
