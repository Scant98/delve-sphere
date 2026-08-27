import 'models.dart';

/// UI-only mock data. Nothing here talks to DELVE Sphere's real gRPC/REST
/// backend — swap this module for the API layer when that work begins.
class MockData {
  MockData._();

  static const List<Site> sites = [
    Site(
      id: 'st-01',
      name: 'Kilimani Business Park',
      location: 'Nairobi, Kenya',
      status: DeviceStatus.online,
      deviceCount: 214,
      activeAlerts: 1,
      serviceTier: 'DELVE Premier',
    ),
    Site(
      id: 'st-02',
      name: 'Msasani Hotel & Residences',
      location: 'Dar es Salaam, Tanzania',
      status: DeviceStatus.warning,
      deviceCount: 168,
      activeAlerts: 3,
      serviceTier: 'DELVE Elite',
    ),
    Site(
      id: 'st-03',
      name: 'Northgate Logistics Campus',
      location: 'Kampala, Uganda',
      status: DeviceStatus.online,
      deviceCount: 96,
      activeAlerts: 0,
      serviceTier: 'DELVE Assure',
    ),
    Site(
      id: 'st-04',
      name: 'Coral Bay Medical Centre',
      location: 'Zanzibar, Tanzania',
      status: DeviceStatus.critical,
      deviceCount: 132,
      activeAlerts: 2,
      serviceTier: 'DELVE Elite',
    ),
  ];

  static const List<AlertItem> alerts = [
    AlertItem(
      id: 'al-01',
      title: 'Camera offline — Loading Dock B',
      site: 'Coral Bay Medical Centre',
      domain: SolutionDomain.vision,
      severity: AlertSeverity.critical,
      timeAgo: '4m ago',
    ),
    AlertItem(
      id: 'al-02',
      title: 'Door forced — Service Entrance',
      site: 'Coral Bay Medical Centre',
      domain: SolutionDomain.access,
      severity: AlertSeverity.critical,
      timeAgo: '11m ago',
    ),
    AlertItem(
      id: 'al-03',
      title: 'Switch uplink degraded — Core-02',
      site: 'Msasani Hotel & Residences',
      domain: SolutionDomain.network,
      severity: AlertSeverity.warning,
      timeAgo: '38m ago',
    ),
    AlertItem(
      id: 'al-04',
      title: 'Gateway battery low — GW-114',
      site: 'Msasani Hotel & Residences',
      domain: SolutionDomain.iot,
      severity: AlertSeverity.warning,
      timeAgo: '1h ago',
      acknowledged: true,
    ),
    AlertItem(
      id: 'al-05',
      title: 'Access point rejoined mesh — AP-22',
      site: 'Kilimani Business Park',
      domain: SolutionDomain.network,
      severity: AlertSeverity.info,
      timeAgo: '2h ago',
      acknowledged: true,
    ),
  ];

  static const List<CameraItem> cameras = [
    CameraItem(id: 'cam-01', name: 'Main Entrance', site: 'Kilimani Business Park', status: DeviceStatus.online),
    CameraItem(id: 'cam-02', name: 'Lobby North', site: 'Kilimani Business Park', status: DeviceStatus.online),
    CameraItem(id: 'cam-03', name: 'Parking Level 1', site: 'Kilimani Business Park', status: DeviceStatus.online),
    CameraItem(id: 'cam-04', name: 'Loading Dock B', site: 'Coral Bay Medical Centre', status: DeviceStatus.offline, isLive: false, isRecording: false),
    CameraItem(id: 'cam-05', name: 'Reception', site: 'Msasani Hotel & Residences', status: DeviceStatus.online),
    CameraItem(id: 'cam-06', name: 'Pool Deck', site: 'Msasani Hotel & Residences', status: DeviceStatus.warning),
    CameraItem(id: 'cam-07', name: 'Perimeter East', site: 'Northgate Logistics Campus', status: DeviceStatus.online),
    CameraItem(id: 'cam-08', name: 'Perimeter West', site: 'Northgate Logistics Campus', status: DeviceStatus.online),
  ];

  static const List<PosTerminal> posTerminals = [
    PosTerminal(id: 'pos-01', name: 'Café Register 1', site: 'Kilimani Business Park', vertical: PosVertical.restaurant, formFactor: PosFormFactor.terminal, status: DeviceStatus.online, operatorName: 'A. Mwangi', currency: 'KES', todaySales: 48200, transactionsToday: 63),
    PosTerminal(id: 'pos-02', name: 'Concourse Retail Kiosk', site: 'Kilimani Business Park', vertical: PosVertical.retail, formFactor: PosFormFactor.desktop, status: DeviceStatus.online, operatorName: 'B. Otieno', currency: 'KES', todaySales: 112500, transactionsToday: 41),
    PosTerminal(id: 'pos-03', name: 'Floor Sales Handheld', site: 'Kilimani Business Park', vertical: PosVertical.retail, formFactor: PosFormFactor.mobile, status: DeviceStatus.warning, operatorName: 'C. Njoroge', currency: 'KES', todaySales: 15300, transactionsToday: 9),
    PosTerminal(id: 'pos-04', name: 'Poolside Bar Terminal', site: 'Msasani Hotel & Residences', vertical: PosVertical.restaurant, formFactor: PosFormFactor.terminal, status: DeviceStatus.online, operatorName: 'D. Mushi', currency: 'TZS', todaySales: 986000, transactionsToday: 74),
    PosTerminal(id: 'pos-05', name: 'Gift Shop Register', site: 'Msasani Hotel & Residences', vertical: PosVertical.retail, formFactor: PosFormFactor.desktop, status: DeviceStatus.online, operatorName: 'E. Kileo', currency: 'TZS', todaySales: 214000, transactionsToday: 18),
    PosTerminal(id: 'pos-06', name: 'Room Service Tablet', site: 'Msasani Hotel & Residences', vertical: PosVertical.restaurant, formFactor: PosFormFactor.mobile, status: DeviceStatus.offline, operatorName: 'Unassigned', currency: 'TZS', todaySales: 0, transactionsToday: 0),
    PosTerminal(id: 'pos-07', name: 'Parts Counter Terminal', site: 'Northgate Logistics Campus', vertical: PosVertical.industrial, formFactor: PosFormFactor.desktop, status: DeviceStatus.online, operatorName: 'F. Okello', currency: 'UGX', todaySales: 3420000, transactionsToday: 12),
    PosTerminal(id: 'pos-08', name: 'Warehouse Floor Scanner', site: 'Northgate Logistics Campus', vertical: PosVertical.industrial, formFactor: PosFormFactor.mobile, status: DeviceStatus.online, operatorName: 'G. Auma', currency: 'UGX', todaySales: 890000, transactionsToday: 7),
    PosTerminal(id: 'pos-09', name: 'Pharmacy Register', site: 'Coral Bay Medical Centre', vertical: PosVertical.retail, formFactor: PosFormFactor.terminal, status: DeviceStatus.critical, operatorName: 'H. Suleiman', currency: 'TZS', todaySales: 0, transactionsToday: 0),
  ];

  static const List<PosProduct> posProducts = [
    PosProduct(id: 'pr-01', name: 'Grilled Chicken Wrap', category: 'Mains', price: 850, vertical: PosVertical.restaurant),
    PosProduct(id: 'pr-02', name: 'Beef Samosas (3pc)', category: 'Starters', price: 350, vertical: PosVertical.restaurant),
    PosProduct(id: 'pr-03', name: 'Iced Coffee', category: 'Drinks', price: 400, vertical: PosVertical.restaurant),
    PosProduct(id: 'pr-04', name: 'Margherita Pizza', category: 'Mains', price: 1200, vertical: PosVertical.restaurant),
    PosProduct(id: 'pr-05', name: 'Cotton T-Shirt', category: 'Apparel', price: 1500, vertical: PosVertical.retail, stock: 84),
    PosProduct(id: 'pr-06', name: 'Leather Wallet', category: 'Accessories', price: 3200, vertical: PosVertical.retail, stock: 26),
    PosProduct(id: 'pr-07', name: 'Sunglasses', category: 'Accessories', price: 2800, vertical: PosVertical.retail, stock: 40),
    PosProduct(id: 'pr-08', name: 'Notebook Set', category: 'Stationery', price: 650, vertical: PosVertical.retail, stock: 112),
    PosProduct(id: 'pr-09', name: 'Hex Bolt M10 (box/50)', category: 'Fasteners', price: 45000, vertical: PosVertical.industrial, stock: 210),
    PosProduct(id: 'pr-10', name: 'Safety Gloves (pair)', category: 'Safety', price: 18000, vertical: PosVertical.industrial, stock: 340),
    PosProduct(id: 'pr-11', name: 'Hydraulic Hose 2m', category: 'Parts', price: 96000, vertical: PosVertical.industrial, stock: 18),
    PosProduct(id: 'pr-12', name: 'Steel Bracket', category: 'Parts', price: 12500, vertical: PosVertical.industrial, stock: 76),
  ];

  static const List<PosTransaction> posTransactions = [
    PosTransaction(id: 'tx-01', terminalName: 'Café Register 1', site: 'Kilimani Business Park', vertical: PosVertical.restaurant, currency: 'KES', total: 850, itemCount: 3, method: PaymentMethod.card, reference: 'Table 4', timeAgo: '6m ago'),
    PosTransaction(id: 'tx-02', terminalName: 'Poolside Bar Terminal', site: 'Msasani Hotel & Residences', vertical: PosVertical.restaurant, currency: 'TZS', total: 62000, itemCount: 6, method: PaymentMethod.cash, reference: 'Table 12', timeAgo: '9m ago'),
    PosTransaction(id: 'tx-03', terminalName: 'Concourse Retail Kiosk', site: 'Kilimani Business Park', vertical: PosVertical.retail, currency: 'KES', total: 4300, itemCount: 2, method: PaymentMethod.mobileMoney, reference: 'Walk-in', timeAgo: '14m ago'),
    PosTransaction(id: 'tx-04', terminalName: 'Parts Counter Terminal', site: 'Northgate Logistics Campus', vertical: PosVertical.industrial, currency: 'UGX', total: 145000, itemCount: 4, method: PaymentMethod.card, reference: 'Work order #2291', timeAgo: '27m ago'),
    PosTransaction(id: 'tx-05', terminalName: 'Warehouse Floor Scanner', site: 'Northgate Logistics Campus', vertical: PosVertical.industrial, currency: 'UGX', total: 96000, itemCount: 1, method: PaymentMethod.mobileMoney, reference: 'Work order #2287', timeAgo: '41m ago'),
    PosTransaction(id: 'tx-06', terminalName: 'Gift Shop Register', site: 'Msasani Hotel & Residences', vertical: PosVertical.retail, currency: 'TZS', total: 38000, itemCount: 3, method: PaymentMethod.card, reference: 'Walk-in', timeAgo: '1h ago'),
  ];

  static const List<DoorItem> doors = [
    DoorItem(id: 'dr-01', name: 'Main Entrance', site: 'Kilimani Business Park', isLocked: true, status: DeviceStatus.online, lastEvent: 'Badge access · 09:14'),
    DoorItem(id: 'dr-02', name: 'Server Room', site: 'Kilimani Business Park', isLocked: true, status: DeviceStatus.online, lastEvent: 'Auto-locked · 07:02'),
    DoorItem(id: 'dr-03', name: 'Service Entrance', site: 'Coral Bay Medical Centre', isLocked: false, status: DeviceStatus.critical, lastEvent: 'Forced open · 11m ago'),
    DoorItem(id: 'dr-04', name: 'Pharmacy Store', site: 'Coral Bay Medical Centre', isLocked: true, status: DeviceStatus.online, lastEvent: 'Badge access · 08:41'),
    DoorItem(id: 'dr-05', name: 'Staff Entrance', site: 'Msasani Hotel & Residences', isLocked: true, status: DeviceStatus.online, lastEvent: 'Badge access · 06:55'),
  ];

  static const List<DeviceItem> networkDevices = [
    DeviceItem(id: 'nx-01', name: 'Core Switch 01', modelCode: 'DL-NX-48P-10G', domain: SolutionDomain.network, status: DeviceStatus.online, meta: '48 ports · 34% load'),
    DeviceItem(id: 'nx-02', name: 'Distribution Switch 02', modelCode: 'DL-NX-24P-4X', domain: SolutionDomain.network, status: DeviceStatus.warning, meta: 'Uplink degraded'),
    DeviceItem(id: 'at-01', name: 'Access Point — Lobby', modelCode: 'DL-AP-W6-PRO', domain: SolutionDomain.network, status: DeviceStatus.online, meta: '62 clients'),
    DeviceItem(id: 'at-02', name: 'Access Point — Level 2', modelCode: 'DL-AP-W6-PRO', domain: SolutionDomain.network, status: DeviceStatus.online, meta: '41 clients'),
  ];

  static const List<DeviceItem> iotDevices = [
    DeviceItem(id: 'ed-01', name: 'Edge Gateway 114', modelCode: 'DL-IOT-GW-100', domain: SolutionDomain.iot, status: DeviceStatus.warning, meta: 'Battery 18%'),
    DeviceItem(id: 'ed-02', name: 'Environment Sensor — Lab 3', modelCode: 'DL-IOT-GW-100', domain: SolutionDomain.iot, status: DeviceStatus.online, meta: '22°C · 44% RH'),
    DeviceItem(id: 'ed-03', name: 'Occupancy Sensor — Atrium', modelCode: 'DL-IOT-GW-100', domain: SolutionDomain.iot, status: DeviceStatus.online, meta: '12 present'),
  ];

  static int get totalDevices =>
      sites.fold(0, (sum, s) => sum + s.deviceCount);

  static int get totalActiveAlerts =>
      alerts.where((a) => !a.acknowledged).length;

  static int get sitesNeedingAttention =>
      sites.where((s) => s.status != DeviceStatus.online).length;

  static int get activePosTerminals =>
      posTerminals.where((t) => t.status == DeviceStatus.online).length;

  static int get posTerminalsNeedingAttention =>
      posTerminals.where((t) => t.status != DeviceStatus.online).length;

  static int get posTransactionsToday =>
      posTerminals.fold(0, (sum, t) => sum + t.transactionsToday);

  static List<PosProduct> productsFor(PosVertical vertical) =>
      posProducts.where((p) => p.vertical == vertical).toList();

  /// Terminals report in local currency (KES/TZS/UGX per site) so sales are
  /// never summed across currencies here — only counted or shown per-terminal.
  static String formatMoney(double amount, String currency) {
    final whole = amount.round().toString();
    final buf = StringBuffer();
    for (int i = 0; i < whole.length; i++) {
      if (i > 0 && (whole.length - i) % 3 == 0) buf.write(',');
      buf.write(whole[i]);
    }
    return '$currency $buf';
  }
}
