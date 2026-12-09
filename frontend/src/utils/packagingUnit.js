// Helper satuan kemasan bersama untuk Etalase Pelanggan & Panel Admin
export const getPackagingUnit = (name = "", category = "", desc = "") => {
  const text = `${name} ${category} ${desc}`.toLowerCase();
  if (text.includes("kaleng")) return { unit: "/ Kaleng", unitLabel: "kaleng", form: "Susu / Nutrisi" };
  if (text.includes("box")) return { unit: "/ Box", unitLabel: "box", form: "Susu / Nutrisi" };
  if (text.includes("pack") || text.includes("lembar")) {
    return { unit: "/ Pack", unitLabel: "pack", form: "Alat Kesehatan" };
  }
  if (text.includes("termometer") || text.includes("(unit)") || text.includes("1 unit")) {
    return { unit: "/ Unit", unitLabel: "unit", form: "Alat Kesehatan" };
  }
  if (
    text.includes("sirup") ||
    text.includes("ml") ||
    text.includes("suspensi") ||
    text.includes("cair") ||
    text.includes("obh") ||
    text.includes("tetes") ||
    text.includes("botol")
  ) {
    return { unit: "/ Botol", unitLabel: "botol", form: "Sirup / Cair" };
  }
  if (text.includes("salep") || text.includes("krim") || text.includes("gel") || text.includes("tube")) {
    return { unit: "/ Tube", unitLabel: "tube", form: "Krim / Topikal" };
  }
  if (text.includes("kapsul")) {
    return { unit: "/ Strip", unitLabel: "strip", form: "Kapsul" };
  }
  return { unit: "/ Strip", unitLabel: "strip", form: "Tablet / Kaplet" };
};
