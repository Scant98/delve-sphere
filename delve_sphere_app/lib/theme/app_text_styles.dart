import 'package:flutter/material.dart';
import 'app_colors.dart';

/// Brand book, "10 · Visual Identity — Typography":
/// Headlines: geometric sans, bold, tight tracking — engineered confidence.
/// Body: humanist sans for long-form clarity.
/// Technical: monospace for model codes and configuration.
class AppTextStyles {
  AppTextStyles._();

  static const String _headlineFamily = 'Roboto';
  static const String _bodyFamily = 'Roboto';

  static const TextStyle displayLarge = TextStyle(
    fontFamily: _headlineFamily,
    fontSize: 30,
    fontWeight: FontWeight.w800,
    letterSpacing: -0.6,
    height: 1.15,
    color: AppColors.textPrimary,
  );

  static const TextStyle headline = TextStyle(
    fontFamily: _headlineFamily,
    fontSize: 22,
    fontWeight: FontWeight.w800,
    letterSpacing: -0.4,
    height: 1.2,
    color: AppColors.textPrimary,
  );

  static const TextStyle title = TextStyle(
    fontFamily: _headlineFamily,
    fontSize: 17,
    fontWeight: FontWeight.w700,
    letterSpacing: -0.2,
    color: AppColors.textPrimary,
  );

  static const TextStyle body = TextStyle(
    fontFamily: _bodyFamily,
    fontSize: 14.5,
    fontWeight: FontWeight.w400,
    height: 1.4,
    color: AppColors.textPrimary,
  );

  static const TextStyle bodyMuted = TextStyle(
    fontFamily: _bodyFamily,
    fontSize: 13.5,
    fontWeight: FontWeight.w400,
    height: 1.4,
    color: AppColors.textSecondary,
  );

  static const TextStyle caption = TextStyle(
    fontFamily: _bodyFamily,
    fontSize: 12,
    fontWeight: FontWeight.w500,
    letterSpacing: 0.2,
    color: AppColors.signalGrey,
  );

  static const TextStyle overline = TextStyle(
    fontFamily: _bodyFamily,
    fontSize: 11,
    fontWeight: FontWeight.w700,
    letterSpacing: 1.4,
    color: AppColors.delveTeal,
  );

  /// Technical strings — model codes, config, device IDs.
  static const TextStyle technical = TextStyle(
    fontFamily: 'monospace',
    fontSize: 12.5,
    fontWeight: FontWeight.w600,
    letterSpacing: 0.2,
    color: AppColors.textSecondary,
  );
}
