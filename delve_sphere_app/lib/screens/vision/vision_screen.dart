import 'package:flutter/material.dart';
import '../../data/mock_data.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../../widgets/camera_thumb.dart';
import 'camera_detail_screen.dart';

class VisionScreen extends StatefulWidget {
  const VisionScreen({super.key});

  @override
  State<VisionScreen> createState() => _VisionScreenState();
}

class _VisionScreenState extends State<VisionScreen> {
  String _filter = 'All';

  @override
  Widget build(BuildContext context) {
    final sites = ['All', ...{for (final c in MockData.cameras) c.site}];
    final cams = _filter == 'All'
        ? MockData.cameras
        : MockData.cameras.where((c) => c.site == _filter).toList();

    return Scaffold(
      backgroundColor: AppColors.abyss,
      appBar: AppBar(title: const Text('Vision')),
      body: Column(
        children: [
          SizedBox(
            height: 44,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 20),
              itemCount: sites.length,
              separatorBuilder: (_, __) => const SizedBox(width: 8),
              itemBuilder: (context, i) {
                final s = sites[i];
                final selected = s == _filter;
                return ChoiceChip(
                  label: Text(s, overflow: TextOverflow.ellipsis),
                  selected: selected,
                  onSelected: (_) => setState(() => _filter = s),
                  backgroundColor: AppColors.surface,
                  selectedColor: AppColors.delveTeal.withValues(alpha: 0.2),
                  labelStyle: AppTextStyles.caption.copyWith(
                    color: selected ? AppColors.delveTeal : AppColors.textPrimary,
                  ),
                  side: BorderSide(
                    color: selected ? AppColors.delveTeal : AppColors.surfaceBorder,
                  ),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                );
              },
            ),
          ),
          const SizedBox(height: 14),
          Expanded(
            child: GridView.builder(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 2,
                mainAxisSpacing: 12,
                crossAxisSpacing: 12,
                childAspectRatio: 1.35,
              ),
              itemCount: cams.length,
              itemBuilder: (context, i) {
                final cam = cams[i];
                return CameraThumb(
                  camera: cam,
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => CameraDetailScreen(camera: cam)),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
