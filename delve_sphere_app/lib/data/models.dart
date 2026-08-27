import 'package:flutter/material.dart';
import '../theme/app_colors.dart';

enum DeviceStatus { online, warning, critical, offline }

extension DeviceStatusX on DeviceStatus {
  Color get color {
    switch (this) {
      case DeviceStatus.online:
        return AppColors.statusOk;
      case DeviceStatus.warning:
        return AppColors.statusWarn;
      case DeviceStatus.critical:
        return AppColors.statusCritical;
      case DeviceStatus.offline:
        return AppColors.statusOffline;
    }
  }

  String get label {
    switch (this) {
      case DeviceStatus.online:
        return 'Online';
      case DeviceStatus.warning:
        return 'Attention';
      case DeviceStatus.critical:
        return 'Critical';
      case DeviceStatus.offline:
        return 'Offline';
    }
  }
}

enum SolutionDomain { network, vision, access, iot, pos }

extension SolutionDomainX on SolutionDomain {
  String get label {
    switch (this) {
      case SolutionDomain.network:
        return 'Network';
      case SolutionDomain.vision:
        return 'Vision';
      case SolutionDomain.access:
        return 'Access';
      case SolutionDomain.iot:
        return 'IoT';
      case SolutionDomain.pos:
        return 'POS';
    }
  }

  IconData get icon {
    switch (this) {
      case SolutionDomain.network:
        return Icons.hub_outlined;
      case SolutionDomain.vision:
        return Icons.videocam_outlined;
      case SolutionDomain.access:
        return Icons.lock_outline;
      case SolutionDomain.iot:
        return Icons.sensors_outlined;
      case SolutionDomain.pos:
        return Icons.point_of_sale_outlined;
    }
  }
}

/// The three DELVE POS form factors — one Sphere backend, three shells.
/// `mobile` and `desktop` are the phone/tablet and Windows·macOS·Linux
/// builds of this same app; `terminal` is that same Flutter UI running as
/// the primary interface on dedicated Android POS/payment hardware.
enum PosFormFactor { mobile, desktop, terminal }

extension PosFormFactorX on PosFormFactor {
  String get label {
    switch (this) {
      case PosFormFactor.mobile:
        return 'Mobile';
      case PosFormFactor.desktop:
        return 'Desktop';
      case PosFormFactor.terminal:
        return 'Terminal';
    }
  }

  IconData get icon {
    switch (this) {
      case PosFormFactor.mobile:
        return Icons.phone_iphone;
      case PosFormFactor.desktop:
        return Icons.desktop_windows_outlined;
      case PosFormFactor.terminal:
        return Icons.point_of_sale;
    }
  }
}

/// Verticals DELVE POS ships presets for — same register engine, different
/// catalog shape and checkout context (table vs. customer vs. work order).
enum PosVertical { restaurant, retail, industrial }

extension PosVerticalX on PosVertical {
  String get label {
    switch (this) {
      case PosVertical.restaurant:
        return 'Restaurant';
      case PosVertical.retail:
        return 'Retail shop';
      case PosVertical.industrial:
        return 'Industrial';
    }
  }

  String get contextLabel {
    switch (this) {
      case PosVertical.restaurant:
        return 'Table';
      case PosVertical.retail:
        return 'Customer';
      case PosVertical.industrial:
        return 'Work order';
    }
  }

  IconData get icon {
    switch (this) {
      case PosVertical.restaurant:
        return Icons.restaurant_outlined;
      case PosVertical.retail:
        return Icons.storefront_outlined;
      case PosVertical.industrial:
        return Icons.precision_manufacturing_outlined;
    }
  }
}

enum PaymentMethod { cash, card, mobileMoney }

extension PaymentMethodX on PaymentMethod {
  String get label {
    switch (this) {
      case PaymentMethod.cash:
        return 'Cash';
      case PaymentMethod.card:
        return 'Card';
      case PaymentMethod.mobileMoney:
        return 'Mobile money';
    }
  }

  IconData get icon {
    switch (this) {
      case PaymentMethod.cash:
        return Icons.payments_outlined;
      case PaymentMethod.card:
        return Icons.credit_card;
      case PaymentMethod.mobileMoney:
        return Icons.phone_android;
    }
  }
}

class Site {
  final String id;
  final String name;
  final String location;
  final DeviceStatus status;
  final int deviceCount;
  final int activeAlerts;
  final String serviceTier;

  const Site({
    required this.id,
    required this.name,
    required this.location,
    required this.status,
    required this.deviceCount,
    required this.activeAlerts,
    required this.serviceTier,
  });
}

class DeviceItem {
  final String id;
  final String name;
  final String modelCode;
  final SolutionDomain domain;
  final DeviceStatus status;
  final String meta;

  const DeviceItem({
    required this.id,
    required this.name,
    required this.modelCode,
    required this.domain,
    required this.status,
    required this.meta,
  });
}

enum AlertSeverity { info, warning, critical }

extension AlertSeverityX on AlertSeverity {
  Color get color {
    switch (this) {
      case AlertSeverity.info:
        return AppColors.delveTeal;
      case AlertSeverity.warning:
        return AppColors.statusWarn;
      case AlertSeverity.critical:
        return AppColors.statusCritical;
    }
  }

  String get label {
    switch (this) {
      case AlertSeverity.info:
        return 'Info';
      case AlertSeverity.warning:
        return 'Warning';
      case AlertSeverity.critical:
        return 'Critical';
    }
  }
}

class AlertItem {
  final String id;
  final String title;
  final String site;
  final SolutionDomain domain;
  final AlertSeverity severity;
  final String timeAgo;
  final bool acknowledged;

  const AlertItem({
    required this.id,
    required this.title,
    required this.site,
    required this.domain,
    required this.severity,
    required this.timeAgo,
    this.acknowledged = false,
  });
}

class CameraItem {
  final String id;
  final String name;
  final String site;
  final bool isLive;
  final bool isRecording;
  final DeviceStatus status;

  const CameraItem({
    required this.id,
    required this.name,
    required this.site,
    required this.status,
    this.isLive = true,
    this.isRecording = true,
  });
}

class DoorItem {
  final String id;
  final String name;
  final String site;
  final bool isLocked;
  final DeviceStatus status;
  final String lastEvent;

  const DoorItem({
    required this.id,
    required this.name,
    required this.site,
    required this.isLocked,
    required this.status,
    required this.lastEvent,
  });
}

class PosTerminal {
  final String id;
  final String name;
  final String site;
  final PosVertical vertical;
  final PosFormFactor formFactor;
  final DeviceStatus status;
  final String operatorName;
  final String currency;
  final double todaySales;
  final int transactionsToday;

  const PosTerminal({
    required this.id,
    required this.name,
    required this.site,
    required this.vertical,
    required this.formFactor,
    required this.status,
    required this.operatorName,
    required this.currency,
    required this.todaySales,
    required this.transactionsToday,
  });
}

class PosProduct {
  final String id;
  final String name;
  final String category;
  final double price;
  final PosVertical vertical;
  final int? stock;

  const PosProduct({
    required this.id,
    required this.name,
    required this.category,
    required this.price,
    required this.vertical,
    this.stock,
  });
}

class PosTransaction {
  final String id;
  final String terminalName;
  final String site;
  final PosVertical vertical;
  final String currency;
  final double total;
  final int itemCount;
  final PaymentMethod method;
  final String reference;
  final String timeAgo;

  const PosTransaction({
    required this.id,
    required this.terminalName,
    required this.site,
    required this.vertical,
    required this.currency,
    required this.total,
    required this.itemCount,
    required this.method,
    required this.reference,
    required this.timeAgo,
  });
}
