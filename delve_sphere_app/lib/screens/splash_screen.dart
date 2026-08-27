import 'package:flutter/material.dart';
import '../theme/app_colors.dart';
import '../theme/app_text_styles.dart';
import '../widgets/sonar_mark.dart';
import 'auth/login_screen.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    Future.delayed(const Duration(milliseconds: 1800), () {
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const LoginScreen()),
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.abyss,
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            SonarMark(
              size: 180,
              center: Image.asset(
                'assets/images/delve_mark.png',
                width: 40,
              ),
            ),
            const SizedBox(height: 28),
            Text(
              'DELVE',
              style: AppTextStyles.displayLarge.copyWith(
                fontSize: 34,
                letterSpacing: 2,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'Go deeper. Build intelligent environments.',
              style: AppTextStyles.body.copyWith(
                color: AppColors.delveTeal,
                fontStyle: FontStyle.italic,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'SPHERE',
              style: AppTextStyles.overline.copyWith(letterSpacing: 4),
            ),
          ],
        ),
      ),
    );
  }
}
