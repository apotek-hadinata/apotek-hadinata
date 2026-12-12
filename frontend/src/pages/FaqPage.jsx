import React, { useState } from "react";
import { ChevronDown } from "lucide-react";

const FAQ_CATEGORIES = [
  { id: "all", label: "Semua" },
  { id: "order", label: "Pemesanan & Pembayaran" },
  { id: "delivery", label: "Pengantaran" },
  { id: "product", label: "Produk & Layanan" },
];

const FAQ_ITEMS = [
  {
    id: "jam-layanan",
    category: "order",
    question: "Kapan pesanan online dapat dibuat di Apotek Hadinata?",
    answer:
      "Pemesanan online dibuka setiap hari pukul 07.00 – 16.00 WIB selama kuota pengantaran tersedia. Gerai fisik buka pukul 07.00 – 21.00 WIB.",
  },
  {
    id: "cara-pesan",
    category: "order",
    question: "Bagaimana cara memesan produk secara online?",
    answer:
      "Pilih produk di Katalog, masukkan ke keranjang, atur titik alamat di peta, lalu pilih metode pembayaran.",
  },
  {
    id: "metode-bayar",
    category: "order",
    question: "Metode pembayaran apa saja yang tersedia?",
    answer:
      "Tersedia Transfer Bank, QRIS, dan COD (maksimal Rp 200.000).",
  },
  {
    id: "wilayah-antar",
    category: "delivery",
    question: "Wilayah mana saja yang terjangkau layanan antar kurir?",
    answer:
      "Kurir Apotek Hadinata melayani wilayah Sampit dan sekitarnya hingga jarak 25 km dari gerai Jalan Kopi Selatan, Mentawa Baru Hilir, Kec. Mentawa Baru Ketapang, Kotawaringin Timur.",
  },
  {
    id: "jadwal-ongkir",
    category: "delivery",
    question: "Kapan jadwal pengantaran dan berapa biaya ongkos kirimnya?",
    answer:
      "Pengantaran tersedia pukul 07.00 – 11.00 WIB dan 13.00 – 16.30 WIB. Ongkir mulai Rp 10.000, gratis untuk belanja minimal Rp 150.000.",
  },
  {
    id: "lacak-terima",
    category: "delivery",
    question: "Bagaimana cara memantau status pengiriman pesanan saya?",
    answer:
      "Pantau status pengiriman di menu Pesanan. Bukti serah terima dari kurir juga tampil di detail pesanan.",
  },
  {
    id: "keaslian-kedaluwarsa",
    category: "product",
    question: "Apakah produk dijamin resmi dan aman masa kedaluwarsanya?",
    answer:
      "Semua produk bersumber dari distributor resmi terdaftar BPOM RI. Produk yang mendekati masa kedaluwarsa ditarik dari etalase.",
  },
  {
    id: "batas-obat",
    category: "product",
    question: "Mengapa pembelian produk obat dibatasi maksimal 10 unit?",
    answer:
      "Batas 10 unit per produk berlaku untuk keamanan penggunaan obat tanpa resep dan pemerataan stok.",
  },
  {
    id: "konsultasi",
    category: "product",
    question: "Bagaimana jika saya ingin berkonsultasi sebelum membeli obat?",
    answer:
      "Hubungi apoteker kami lewat menu Chat atau tombol tanya pada halaman detail produk.",
  },
];

export const FaqPage = ({ initialCategory = "all" }) => {
  const [activeCategory, setActiveCategory] = useState(initialCategory || "all");
  const [openId, setOpenId] = useState(() => {
    const first = FAQ_ITEMS.find(
      (item) => (initialCategory || "all") === "all" || item.category === initialCategory
    );
    return first ? first.id : FAQ_ITEMS[0].id;
  });

  const filteredItems = FAQ_ITEMS.filter(
    (item) => activeCategory === "all" || item.category === activeCategory
  );

  return (
    <div className="faq-page-shell">
      <div className="faq-page-header">
        <h1 className="faq-page-title">Pertanyaan Umum (FAQ)</h1>
        <p className="faq-page-sub">
          Pertanyaan yang sering ditanyakan
        </p>
      </div>

      <div className="faq-cat-bar" role="tablist" aria-label="Kategori FAQ">
        {FAQ_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={activeCategory === cat.id}
            className={`faq-cat-pill ${activeCategory === cat.id ? "is-active" : ""}`}
            onClick={() => {
              setActiveCategory(cat.id);
              const first = FAQ_ITEMS.find((item) => cat.id === "all" || item.category === cat.id);
              if (first) setOpenId(first.id);
            }}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="faq-list-card">
        {filteredItems.map((item) => {
          const isOpen = openId === item.id;
          return (
            <div key={item.id} className={`faq-item ${isOpen ? "is-open" : ""}`}>
              <button
                type="button"
                className="faq-question-btn"
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? null : item.id)}
              >
                <span>{item.question}</span>
                <ChevronDown size={17} className="faq-chevron" />
              </button>
              {isOpen && <div className="faq-answer-body">{item.answer}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
};
