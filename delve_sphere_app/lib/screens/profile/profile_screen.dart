import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../auth/login_screen.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.abyss,
      appBar: AppBar(title: const Text('Profile')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Row(
            children: [
              Container(
                width: 60,
                height: 60,
                decoration: const BoxDecoration(
                  color: AppColors.deepCurrent,
                  shape: BoxShape.circle,
                ),
                child: const Center(
                  child: Text('AO', style: TextStyle(color: AppColors.textPrimary, fontWeight: FontWeight.w800, fontSize: 18)),
                ),
              ),
              const SizedBox(width: 16),
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Amara Okello', style: AppTextStyles.title),
                    SizedBox(height: 3),
                    Text('Facilities Operations Lead', style: AppTextStyles.bodyMuted),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 24),
          const _Card(
            children: [
              _Row(icon: Icons.workspace_premium_outlined, label: 'Service tier', value: 'DELVE Elite'),
              Divider(height: 24),
              _Row(icon: Icons.apartment_outlined, label: 'Sites managed', value: '4'),
              Divider(height: 24),
              _Row(icon: Icons.badge_outlined, label: 'Role', value: 'Administrator'),
            ],
          ),
          const SizedBox(height: 20),
          const Text('Settings', style: AppTextStyles.overline),
          const SizedBox(height: 10),
          const _Card(
            children: [
              _NavRow(icon: Icons.notifications_outlined, label: 'Notification preferences'),
              Divider(height: 1),
              _NavRow(icon: Icons.fingerprint, label: 'Biometric & security'),
              Divider(height: 1),
              _NavRow(icon: Icons.groups_outlined, label: 'Team & permissions'),
              Divider(height: 1),
              _NavRow(icon: Icons.support_agent_outlined, label: 'DELVE Care support'),
              Divider(height: 1),
              _NavRow(icon: Icons.description_outlined, label: 'Service agreement'),
            ],
          ),
          const SizedBox(height: 28),
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: () => Navigator.of(context).pushAndRemoveUntil(
                MaterialPageRoute(builder: (_) => const LoginScreen()),
                (route) => false,
              ),
              icon: const Icon(Icons.logout, size: 18),
              label: const Text('Sign out'),
            ),
          ),
          const SizedBox(height: 16),
          const Center(
            child: Text('DELVE Sphere · v0.1.0', style: AppTextStyles.caption),
          ),
        ],
      ),
    );
  }
}

class _Card extends StatelessWidget {
  final List<Widget> children;
  const _Card({required this.children});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.surfaceBorder),
      ),
      child: Column(children: children),
    );
  }
}

class _Row extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  const _Row({required this.icon, required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, size: 18, color: AppColors.delveTeal),
        const SizedBox(width: 12),
        Expanded(child: Text(label, style: AppTextStyles.body)),
        Text(value, style: AppTextStyles.body.copyWith(fontWeight: FontWeight.w700)),
      ],
    );
  }
}

class _NavRow extends StatelessWidget {
  final IconData icon;
  final String label;
  const _NavRow({required this.icon, required this.label});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: () {},
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 14),
        child: Row(
          children: [
            Icon(icon, size: 18, color: AppColors.textSecondary),
            const SizedBox(width: 12),
            Expanded(child: Text(label, style: AppTextStyles.body)),
            const Icon(Icons.chevron_right, size: 18, color: AppColors.signalGrey),
          ],
        ),
      ),
    );
  }
}
