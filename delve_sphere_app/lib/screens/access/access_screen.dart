import 'package:flutter/material.dart';
import '../../data/mock_data.dart';
import '../../data/models.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../../widgets/door_tile.dart';

class AccessScreen extends StatelessWidget {
  const AccessScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final bySite = <String, List<DoorItem>>{};
    for (final door in MockData.doors) {
      bySite.putIfAbsent(door.site, () => []).add(door);
    }

    return Scaffold(
      backgroundColor: AppColors.abyss,
      appBar: AppBar(title: const Text('Access')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          for (final entry in bySite.entries) ...[
            Text(entry.key, style: AppTextStyles.overline),
            const SizedBox(height: 10),
            for (final door in entry.value) ...[
              DoorTile(door: door),
              const SizedBox(height: 10),
            ],
            const SizedBox(height: 12),
          ],
        ],
      ),
    );
  }
}
