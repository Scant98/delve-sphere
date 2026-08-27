import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../../widgets/sonar_mark.dart';
import '../shell/app_shell.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _emailController = TextEditingController(text: 'ops@kilimani-park.delve.io');
  final _passwordController = TextEditingController();
  bool _obscure = true;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  void _signIn() {
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(builder: (_) => const AppShell()),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.abyss,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SizedBox(height: 16),
              const SonarMark(
                size: 84,
                animate: false,
              ),
              const SizedBox(height: 24),
              Text('Sign in to Sphere', style: AppTextStyles.displayLarge.copyWith(fontSize: 26)),
              const SizedBox(height: 8),
              const Text(
                'One pane of glass for network, vision,\naccess and IoT — across every site.',
                style: AppTextStyles.bodyMuted,
              ),
              const SizedBox(height: 32),
              const Text('Work email', style: AppTextStyles.caption),
              const SizedBox(height: 8),
              TextField(
                controller: _emailController,
                style: AppTextStyles.body,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(
                  hintText: 'you@company.com',
                  prefixIcon: Icon(Icons.mail_outline, size: 20, color: AppColors.signalGrey),
                ),
              ),
              const SizedBox(height: 18),
              const Text('Password', style: AppTextStyles.caption),
              const SizedBox(height: 8),
              TextField(
                controller: _passwordController,
                style: AppTextStyles.body,
                obscureText: _obscure,
                decoration: InputDecoration(
                  hintText: '••••••••••',
                  prefixIcon: const Icon(Icons.lock_outline, size: 20, color: AppColors.signalGrey),
                  suffixIcon: IconButton(
                    icon: Icon(
                      _obscure ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                      size: 20,
                      color: AppColors.signalGrey,
                    ),
                    onPressed: () => setState(() => _obscure = !_obscure),
                  ),
                ),
              ),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () {},
                  child: const Text('Forgot password?'),
                ),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: _signIn,
                  child: const Text('Sign in'),
                ),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: _signIn,
                  icon: const Icon(Icons.fingerprint, size: 20),
                  label: const Text('Use biometric sign-in'),
                ),
              ),
              const SizedBox(height: 28),
              Center(
                child: Text.rich(
                  TextSpan(
                    text: 'Protected by DELVE Secure Access · ',
                    style: AppTextStyles.caption,
                    children: [
                      TextSpan(
                        text: 'Support',
                        style: AppTextStyles.caption.copyWith(color: AppColors.delveTeal),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
