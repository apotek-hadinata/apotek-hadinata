"use strict";

const bcrypt = require("bcrypt");
const {
  User,
  Category,
  Medicine,
  MedicineBatch,
  StockLog,
  CustomerAddress,
  SystemSetting,
  DeliveryBatch,
  ActivityLog,
} = require("../models");

// Helper: tambah hari dari tanggal hari ini dalam format YYYY-MM-DD
const addDaysISO = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

module.exports = {
  async up() {
    const hashedPassword = await bcrypt.hash("password123", 10);

    // 1. SEED AKUN DEMO RESMI (IDEMPOTENT)
    const demoUsers = [
      {
        name: "Admin Apotek Hadinata",
        email: "admin@apotekhadinata.com",
        phone: "081278785387",
        password: hashedPassword,
        role: "admin",
        address: "Gerai Utama Apotek Hadinata, Jl. Jenderal Sudirman No. 12, Sampit, Kotawaringin Timur",
      },
      {
        name: "Budi Santoso",
        email: "budi@gmail.com",
        phone: "081328901122",
        password: hashedPassword,
        role: "user",
        address: "Jl. Ahmad Yani No. 42, Mentawa Baru Hilir, Sampit, Kotawaringin Timur",
      },
      {
        name: "Rizky Pratama",
        email: "kurir@apotekhadinata.com",
        phone: "085729443310",
        password: hashedPassword,
        role: "kurir",
        courier_status: "available",
        license_plate: "KH 4218 FA",
        is_active: true,
        address: "Pool Logistik Internal Apotek Hadinata, Jl. Jenderal Sudirman, Sampit",
      },
    ];

    let adminUser = null;
    let budiUser = null;
    for (const u of demoUsers) {
      const [userRecord, created] = await User.findOrCreate({
        where: { email: u.email },
        defaults: u,
      });
      if (!created) {
        // Jika user sudah ada, pastikan password direset kembali ke password123
        await userRecord.update({
          password: hashedPassword,
          name: u.name,
          phone: u.phone,
          role: u.role,
          address: u.address,
          ...(u.courier_status ? { courier_status: u.courier_status } : {}),
          ...(u.license_plate ? { license_plate: u.license_plate } : {}),
          is_active: true,
        });
      }
      if (u.role === "admin") adminUser = userRecord;
      if (u.email === "budi@gmail.com") budiUser = userRecord;
    }

    // 2. SEED KATEGORI FARMASI RESMI
    const categoryDefinitions = [
      {
        name: "Demam & Pereda Nyeri",
        desc: "Analgesik dan antipiretik untuk menurunkan demam, sakit kepala, nyeri gigi, serta nyeri otot ringan.",
      },
      {
        name: "Batuk, Flu & Alergi",
        desc: "Sediaan tablet dan sirup untuk meredakan gejala influenza, hidung tersumbat, batuk berdahak/kering, dan alergi.",
      },
      {
        name: "Vitamin & Suplemen Imun",
        desc: "Multivitamin harian, vitamin C, D3, dan imunomodulator untuk memelihara daya tahan tubuh.",
      },
      {
        name: "Saluran Pencernaan & Maag",
        desc: "Antasida lambung, pereda kembung, larutan elektrolit rehidrasi, dan obat diare non-resep.",
      },
      {
        name: "Antiseptik, Kulit & P3K",
        desc: "Cairan antiseptik luka, krim kulit topikal, plester medis, dan perlengkapan pertolongan pertama.",
      },
      {
        name: "Obat Mata & THT",
        desc: "Tetes mata steril pelembap iritasi ringan serta perawatan telinga, hidung, dan tenggorokan.",
      },
    ];

    const categoryMap = {};
    for (const cat of categoryDefinitions) {
      const [record] = await Category.findOrCreate({
        where: { name: cat.name },
        defaults: cat,
      });
      categoryMap[cat.name] = record.id;
    }

    // 3. SEED 16 PRODUK OBAT OTC REALISTIS + MULTI-BATCH FEFO
    const medicineDefinitions = [
      {
        category: "Demam & Pereda Nyeri",
        name: "Sanmol Paracetamol 500 mg (Strip 4 Tablet)",
        SKU_code: "OBT-DEM-001",
        price: 4500,
        desc: "Mengandung Paracetamol 500 mg untuk menurunkan demam serta meredakan sakit kepala dan sakit gigi. Dosis dewasa: 1 tablet 3-4 kali sehari sesudah makan.",
        batches: [
          { batch_number: "BCH-SNM-26A", expiry_date: addDaysISO(55), stock: 18 },
          { batch_number: "BCH-SNM-27B", expiry_date: addDaysISO(410), stock: 60 },
        ],
      },
      {
        category: "Demam & Pereda Nyeri",
        name: "Panadol Extra Kaplet (Strip 10 Kaplet)",
        SKU_code: "OBT-DEM-002",
        price: 15500,
        desc: "Kombinasi Paracetamol 500 mg dan Caffeine 65 mg untuk meredakan sakit kepala membandel dan nyeri gigi. Dosis dewasa: 1 kaplet 3-4 kali sehari.",
        batches: [
          { batch_number: "BCH-PND-27A", expiry_date: addDaysISO(320), stock: 45 },
        ],
      },
      {
        category: "Demam & Pereda Nyeri",
        name: "Tempra Paracetamol Sirup Anak Rasa Anggur 60 ml",
        SKU_code: "OBT-DEM-003",
        price: 52000,
        desc: "Sirup penurun panas dan pereda nyeri khusus anak usia 2-6 tahun bebas alkohol. Gunakan sendok takar sesuai berat badan/usia pada kemasan.",
        batches: [
          { batch_number: "BCH-TMP-26X", expiry_date: addDaysISO(22), stock: 9 },
          { batch_number: "BCH-TMP-27C", expiry_date: addDaysISO(365), stock: 24 },
        ],
      },
      {
        category: "Demam & Pereda Nyeri",
        name: "Proris Ibuprofen Suspensi Sirup 60 ml",
        SKU_code: "OBT-DEM-004",
        price: 34500,
        desc: "Suspensi Ibuprofen 100 mg/5 ml untuk menurunkan demam pada anak serta meredakan nyeri ringan hingga sedang. Diminum sesudah makan.",
        batches: [
          { batch_number: "BCH-PRO-27A", expiry_date: addDaysISO(290), stock: 28 },
        ],
      },
      {
        category: "Batuk, Flu & Alergi",
        name: "OBH Combi Batuk Berdahak Menthol Sirup 100 ml",
        SKU_code: "OBT-FLU-001",
        price: 19500,
        desc: "Obat batuk hitam ekspektoran untuk mengencerkan dahak dan melegakan tenggorokan disertai gejala flu. Dewasa: 3 kali sehari 3 sendok takar (15 ml).",
        batches: [
          { batch_number: "BCH-OBH-26B", expiry_date: addDaysISO(68), stock: 15 },
          { batch_number: "BCH-OBH-27D", expiry_date: addDaysISO(430), stock: 35 },
        ],
      },
      {
        category: "Batuk, Flu & Alergi",
        name: "Siladex Antitussive Batuk Kering Sirup 60 ml",
        SKU_code: "OBT-FLU-002",
        price: 18000,
        desc: "Sirup bebas gula dan bebas alkohol untuk meredakan batuk tidak berdahak (batuk kering) yang disertai alergi. Dapat menyebabkan kantuk.",
        batches: [
          { batch_number: "BCH-SLD-27A", expiry_date: addDaysISO(350), stock: 32 },
        ],
      },
      {
        category: "Batuk, Flu & Alergi",
        name: "Decolgen Flu & Batuk (Strip 4 Tablet)",
        SKU_code: "OBT-FLU-003",
        price: 3800,
        desc: "Meredakan gejala flu seperti sakit kepala, demam, bersin-bersin, dan hidung tersumbat. Dewasa: 1 tablet 3 kali sehari sesudah makan.",
        batches: [
          { batch_number: "BCH-DCL-26K", expiry_date: addDaysISO(18), stock: 12 },
          { batch_number: "BCH-DCL-27M", expiry_date: addDaysISO(390), stock: 70 },
        ],
      },
      {
        category: "Vitamin & Suplemen Imun",
        name: "Imboost Force Suplemen Daya Tahan Tubuh (Strip 10 Kaplet)",
        SKU_code: "SUP-VIT-001",
        price: 84000,
        desc: "Suplemen kesehatan dengan Echinacea purpurea 250 mg, Black Elderberry 400 mg, dan Zn Picolinate 10 mg untuk membantu memelihara daya tahan tubuh.",
        batches: [
          { batch_number: "BCH-IMB-27A", expiry_date: addDaysISO(480), stock: 40 },
        ],
      },
      {
        category: "Vitamin & Suplemen Imun",
        name: "Enervon-C Multivitamin C 500 mg & B-Kompleks (Strip 4 Tablet)",
        SKU_code: "SUP-VIT-002",
        price: 6500,
        desc: "Kombinasi Vitamin C 500 mg dan Vitamin B Kompleks untuk menjaga stamina harian dan membantu pemulihan tubuh setelah sakit. 1 tablet sehari.",
        batches: [
          { batch_number: "BCH-ENV-26C", expiry_date: addDaysISO(74), stock: 25 },
          { batch_number: "BCH-ENV-27F", expiry_date: addDaysISO(520), stock: 80 },
        ],
      },
      {
        category: "Vitamin & Suplemen Imun",
        name: "Prove D3-1000 IU Vitamin D3 (Strip 10 Tablet)",
        SKU_code: "SUP-VIT-003",
        price: 36000,
        desc: "Memenuhi kebutuhan Vitamin D dengan cepat pada kondisi tertentu seperti lanjut usia, risiko tinggi, atau pemeliharaan imunitas harian. 1 kali sehari 1 tablet.",
        batches: [
          { batch_number: "BCH-PRV-27B", expiry_date: addDaysISO(440), stock: 38 },
        ],
      },
      {
        category: "Saluran Pencernaan & Maag",
        name: "Promag Tablet Kunyah Antasida Maag (Strip 12 Tablet)",
        SKU_code: "OBT-GI-001",
        price: 9800,
        desc: "Mengandung Hydrotalcite, Magnesium Hydroxide, dan Simethicone untuk meredakan mual, nyeri lambung, nyeri ulu hati, dan perut kembung. Dikunyah 1 jam sebelum makan.",
        batches: [
          { batch_number: "BCH-PRM-27A", expiry_date: addDaysISO(460), stock: 65 },
        ],
      },
      {
        category: "Saluran Pencernaan & Maag",
        name: "Mylanta Cair Suspensi Maag & Kembung Botol 150 ml",
        SKU_code: "OBT-GI-002",
        price: 49500,
        desc: "Suspensi cair antasida bekerja cepat melapisi dinding lambung untuk meredakan asam lambung berlebih dan begah. 1-2 sendok takar (5-10 ml) di antara waktu makan.",
        batches: [
          { batch_number: "BCH-MYL-27A", expiry_date: addDaysISO(310), stock: 22 },
        ],
      },
      {
        category: "Saluran Pencernaan & Maag",
        name: "New Diatabs Attapulgite 600 mg Obat Diare (Strip 4 Tablet)",
        SKU_code: "OBT-GI-003",
        price: 3500,
        desc: "Activated Attapulgite 600 mg untuk pengobatan simtomatik pada diare non-spesifik dengan menyerap racun dan bakteri di saluran pencernaan.",
        batches: [
          { batch_number: "BCH-DTB-27A", expiry_date: addDaysISO(500), stock: 54 },
        ],
      },
      {
        category: "Antiseptik, Kulit & P3K",
        name: "Betadine Antiseptic Solution Povidone-Iodine 10% Botol 30 ml",
        SKU_code: "P3K-ANT-001",
        price: 29000,
        desc: "Cairan antiseptik luka dengan Povidone-Iodine 10% untuk membunuh kuman penyebab infeksi pada luka lecet, luka iris, dan luka bakar ringan.",
        batches: [
          { batch_number: "BCH-BTD-27E", expiry_date: addDaysISO(540), stock: 30 },
        ],
      },
      {
        category: "Antiseptik, Kulit & P3K",
        name: "Bioplacenton Gel Perawatan Luka Bakar Ringan Tube 15 g",
        SKU_code: "P3K-ANT-002",
        price: 31500,
        desc: "Gel topikal untuk perawatan jaringan kulit pada luka permukaan dan luka bakar ringan. Oleskan tipis 3-4 kali sehari pada area luka yang telah dibersihkan.",
        batches: [
          { batch_number: "BCH-BIO-26L", expiry_date: addDaysISO(48), stock: 14 },
          { batch_number: "BCH-BIO-27H", expiry_date: addDaysISO(380), stock: 26 },
        ],
      },
      {
        category: "Obat Mata & THT",
        name: "Insto Regular Tetes Mata Iritasi Ringan Botol 7.5 ml",
        SKU_code: "OBT-THT-001",
        price: 16500,
        desc: "Tetes mata steril untuk mengatasi mata merah dan rasa perih akibat iritasi ringan karena debu, asap, angin, atau layar gawai. Teteskan 2-3 tetes pada mata.",
        batches: [
          { batch_number: "BCH-INS-27A", expiry_date: addDaysISO(335), stock: 42 },
        ],
      },
    ];

    for (const item of medicineDefinitions) {
      const categoryId = categoryMap[item.category];
      if (!categoryId) continue;

      const [medRecord] = await Medicine.findOrCreate({
        where: { SKU_code: item.SKU_code },
        defaults: {
          category_id: categoryId,
          name: item.name,
          desc: item.desc,
          price: item.price,
          SKU_code: item.SKU_code,
          status: "in stock",
          is_active: true,
        },
      });

      for (const b of item.batches) {
        const [batchRecord, createdBatch] = await MedicineBatch.findOrCreate({
          where: {
            medicine_id: medRecord.id,
            batch_number: b.batch_number,
          },
          defaults: {
            medicine_id: medRecord.id,
            batch_number: b.batch_number,
            expiry_date: b.expiry_date,
            stock: b.stock,
            reserved_stock: 0,
          },
        });

        if (createdBatch) {
          try {
            await StockLog.create({
              medicine_id: medRecord.id,
              batch_id: batchRecord.id,
              admin_id: adminUser?.id || null,
              activity_type: "stock_in",
              quantity: b.stock,
              stock_before: 0,
              stock_after: b.stock,
              notes: `Penerimaan stok awal kloter ${b.batch_number} (ED: ${b.expiry_date})`,
            });
          } catch {
            // Abaikan bila tabel StockLogs belum tersedia di environment tertentu
          }
        }
      }
    }

    // 4. SEED PENGATURAN OPERASIONAL APOTEK (SYSTEM SETTINGS)
    const defaultSettings = [
      {
        setting_key: "delivery_batch_max_quota",
        setting_value: "10",
        description: "Kuota bawaan maksimal pesanan per shift pengantaran Sampit (bawaan 10)",
      },
      {
        setting_key: "delivery_dispatch_min_packets",
        setting_value: "5",
        description: "Jumlah paket terkumpul sebagai pemicu keberangkatan cepat kurir (bawaan 5 paket)",
      },
      {
        setting_key: "delivery_wave_wait_minutes",
        setting_value: "30",
        description: "Timer tunggu pengumpulan tugas pengantaran setelah pesanan pertama ACC (menit)",
      },
      {
        setting_key: "shift_1_start",
        setting_value: "07:00",
        description: "Jam mulai Shift 1 Pagi pengantaran kurir internal",
      },
      {
        setting_key: "shift_1_end",
        setting_value: "11:00",
        description: "Jam tutup Shift 1 Pagi pengantaran kurir internal",
      },
      {
        setting_key: "shift_2_start",
        setting_value: "13:00",
        description: "Jam mulai Shift 2 Siang pengantaran kurir internal",
      },
      {
        setting_key: "shift_2_end",
        setting_value: "16:30",
        description: "Jam tutup Shift 2 Siang pengantaran kurir internal (16:30 WIB)",
      },
      {
        setting_key: "order_cutoff_time",
        setting_value: "16:00",
        description: "Batas akhir penerimaan pesanan online harian (07:00–16:00 WIB)",
      },
      {
        setting_key: "cod_max_amount",
        setting_value: "200000",
        description: "Batas nominal maksimal pembayaran Cash on Delivery / COD (Rupiah)",
      },
      {
        setting_key: "max_delivery_distance_km",
        setting_value: "25",
        description: "Batas jarak maksimal layanan pengantaran wilayah Sampit (KM)",
      },
      {
        setting_key: "shipping_cost_default",
        setting_value: "10000",
        description: "Tarif standar ongkos kirim kurir internal apotek (Rupiah)",
      },
      {
        setting_key: "free_shipping_min_order",
        setting_value: "150000",
        description: "Ambang batas nominal belanja untuk fasilitas bebas ongkos kirim (Rupiah)",
      },
      {
        setting_key: "apotek_latitude",
        setting_value: "-2.5332",
        description: "Titik koordinat Latitude gerai fisik Apotek Hadinata Sampit",
      },
      {
        setting_key: "apotek_longitude",
        setting_value: "112.9561",
        description: "Titik koordinat Longitude gerai fisik Apotek Hadinata Sampit",
      },
      {
        setting_key: "sipa_number",
        setting_value: "464/SIPA-120/2026",
        description: "Nomor registrasi izin operasional farmasi resmi Apotek Hadinata",
      },
      {
        setting_key: "operational_hours",
        setting_value: "Shift 1: 07.00 - 11.00 | Shift 2: 13.00 - 16.30 WIB (Terima Pesanan 07.00 - 16.00 WIB)",
        description: "Jam operasional pengantaran kurir internal Sampit",
      },
      {
        setting_key: "store_phone",
        setting_value: "+62 812-7878-5387",
        description: "Nomor kontak resmi / WhatsApp CS Apotek Hadinata",
      },
      {
        setting_key: "store_address",
        setting_value: "Gerai Utama Apotek Hadinata, Jl. Jenderal Sudirman No. 12, Sampit, Kotawaringin Timur",
        description: "Alamat gerai fisik farmasi pusat",
      },
    ];

    for (const s of defaultSettings) {
      const [settingRec, settingCreated] = await SystemSetting.findOrCreate({
        where: { setting_key: s.setting_key },
        defaults: {
          ...s,
          updated_by: adminUser?.id || null,
        },
      });
      if (!settingCreated) {
        const val = String(settingRec.setting_value || "");
        const needsSampitFix =
          (s.setting_key === "apotek_latitude" && Number(val) < -5) ||
          (s.setting_key === "apotek_longitude" && Number(val) < 112) ||
          (s.setting_key === "operational_hours" && !val.includes("16.30")) ||
          (s.setting_key === "store_address" && val.toLowerCase().includes("yogyakarta"));
        if (needsSampitFix) {
          await settingRec.update({ setting_value: s.setting_value, description: s.description });
        }
      }
    }

    // 5. SEED BUKU ALAMAT PELANGGAN (CUSTOMER ADDRESSES)
    if (budiUser) {
      const budiAddresses = [
        {
          user_id: budiUser.id,
          label: "Rumah",
          recipient_name: "Budi Santoso",
          recipient_phone: "081328901122",
          address: "Jl. Ahmad Yani No. 42, Mentawa Baru Hilir, Sampit, Kotawaringin Timur 74322 (Pagar hitam)",
          latitude: -2.5358,
          longitude: 112.9560,
          is_default: true,
        },
        {
          user_id: budiUser.id,
          label: "Kantor",
          recipient_name: "Budi Santoso",
          recipient_phone: "081328901122",
          address: "Jl. Tjilik Riwut Km. 3, Sawahan, Mentawa Baru Ketapang, Sampit 74325",
          latitude: -2.5280,
          longitude: 112.9420,
          is_default: false,
        },
      ];

      for (const addr of budiAddresses) {
        const [addrRec, addrCreated] = await CustomerAddress.findOrCreate({
          where: {
            user_id: addr.user_id,
            label: addr.label,
          },
          defaults: addr,
        });
        if (!addrCreated && (Number(addrRec.latitude) < -5 || Number(addrRec.longitude) < 112)) {
          await addrRec.update({
            address: addr.address,
            latitude: addr.latitude,
            longitude: addr.longitude,
            is_default: addr.is_default,
          });
        }
      }
    }

    // 6. SEED SHIFT PENGIRIMAN HARIAN (DELIVERY BATCHES)
    const todayISO = addDaysISO(0);
    for (const batchNum of [1, 2]) {
      await DeliveryBatch.findOrCreate({
        where: {
          delivery_date: todayISO,
          batch_number: batchNum,
        },
        defaults: {
          delivery_date: todayISO,
          batch_number: batchNum,
          start_time: batchNum === 1 ? "07:00" : "13:00",
          end_time: batchNum === 1 ? "11:00" : "16:30",
          capacity: 10,
        },
      });
    }

    // 7. SEED AUDIT LOG PERTAMA (ACTIVITY LOG)
    if (adminUser) {
      await ActivityLog.findOrCreate({
        where: {
          admin_id: adminUser.id,
          action: "SYSTEM_INITIALIZE",
        },
        defaults: {
          admin_id: adminUser.id,
          action: "SYSTEM_INITIALIZE",
          description: "Inisialisasi sistem farmasi, katalog 16 SKU obat non-resep FEFO, buku alamat Sampit, dan pengaturan operasional gerai.",
          entity_type: "SystemSetting",
          entity_id: 1,
          ip_address: "127.0.0.1",
        },
      });
    }
  },

  async down() {
    // Aman: hanya menghapus produk ber-SKU seeder ini tanpa menghapus transaksi user lain
    const seededSkus = [
      "OBT-DEM-001", "OBT-DEM-002", "OBT-DEM-003", "OBT-DEM-004",
      "OBT-FLU-001", "OBT-FLU-002", "OBT-FLU-003",
      "SUP-VIT-001", "SUP-VIT-002", "SUP-VIT-003",
      "OBT-GI-001", "OBT-GI-002", "OBT-GI-003",
      "P3K-ANT-001", "P3K-ANT-002",
      "OBT-THT-001",
    ];
    await Medicine.destroy({ where: { SKU_code: seededSkus } });
  },
};

