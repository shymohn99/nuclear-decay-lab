import type { MapDecayCode, MapRadionuclideRecord } from "../radionuclides";

// Names of the ground-state parent elements in the bundled catalogue.
const elementNames = new Map<string, string>();
for (const line of `H 水素 hydrogen
Be ベリリウム beryllium
C 炭素 carbon
N 窒素 nitrogen
O 酸素 oxygen
F フッ素 fluorine
Ne ネオン neon
Na ナトリウム sodium
Mg マグネシウム magnesium
Al アルミニウム aluminium aluminum
Si ケイ素 silicon
P リン phosphorus
S 硫黄 sulfur
Cl 塩素 chlorine
Ar アルゴン argon
K カリウム potassium
Ca カルシウム calcium
Sc スカンジウム scandium
Ti チタン titanium
V バナジウム vanadium
Cr クロム chromium
Mn マンガン manganese
Fe 鉄 iron
Co コバルト cobalt
Ni ニッケル nickel
Cu 銅 copper
Zn 亜鉛 zinc
Ga ガリウム gallium
Ge ゲルマニウム germanium
As ヒ素 arsenic
Se セレン selenium
Br 臭素 bromine
Kr クリプトン krypton
Rb ルビジウム rubidium
Sr ストロンチウム strontium
Y イットリウム yttrium
Zr ジルコニウム zirconium
Nb ニオブ niobium
Mo モリブデン molybdenum
Tc テクネチウム technetium
Ru ルテニウム ruthenium
Rh ロジウム rhodium
Pd パラジウム palladium
Ag 銀 silver
Cd カドミウム cadmium
In インジウム indium
Sn スズ tin 錫
Sb アンチモン antimony
Te テルル tellurium
I ヨウ素 iodine 沃素
Xe キセノン xenon
Cs セシウム cesium caesium
Ba バリウム barium
La ランタン lanthanum
Ce セリウム cerium
Pr プラセオジム praseodymium
Nd ネオジム neodymium
Pm プロメチウム promethium
Sm サマリウム samarium
Eu ユウロピウム europium
Gd ガドリニウム gadolinium
Tb テルビウム terbium
Dy ジスプロシウム dysprosium
Ho ホルミウム holmium
Er エルビウム erbium
Tm ツリウム thulium
Yb イッテルビウム ytterbium
Lu ルテチウム lutetium
Hf ハフニウム hafnium
Ta タンタル tantalum
W タングステン tungsten
Re レニウム rhenium
Os オスミウム osmium
Ir イリジウム iridium
Pt 白金 platinum プラチナ
Au 金 gold
Hg 水銀 mercury
Tl タリウム thallium
Pb 鉛 lead
Bi ビスマス bismuth
Po ポロニウム polonium
At アスタチン astatine
Rn ラドン radon
Fr フランシウム francium
Ra ラジウム radium
Ac アクチニウム actinium
Th トリウム thorium
Pa プロトアクチニウム protactinium
U ウラン uranium
Np ネプツニウム neptunium
Pu プルトニウム plutonium
Am アメリシウム americium
Cm キュリウム curium
Bk バークリウム berkelium
Cf カリホルニウム californium
Es アインスタイニウム einsteinium
Fm フェルミウム fermium`.split("\n")) {
  const [symbol, ...names] = line.split(" ");
  for (const name of [symbol, ...names]) elementNames.set(name.toLowerCase(), symbol.toLowerCase());
}

const decayTerms: Record<MapDecayCode, string[]> = {
  alpha: ["α", "alpha", "アルファ"],
  "beta-minus": ["β", "β-", "beta", "betaminus", "beta-", "ベータ", "ベータ-"],
  "beta-plus-ec": ["β", "β+", "beta", "betaplus", "beta+", "ベータ", "ベータ+", "ec", "β+/ec"],
  "electron-capture": ["ec", "電子捕獲", "electroncapture"],
  "isomeric-transition": ["it", "異性体遷移", "核異性体転移", "isomerictransition"],
};

export function normalizeNuclideSearch(input: string) {
  const term = input.normalize("NFKC").trim().toLowerCase()
    .replace(/[ぁ-ゖ]/g, (v) => String.fromCharCode(v.charCodeAt(0) + 96))
    .replace(/[\s_]/g, "").replace(/[−–—]/g, "-")
    .replace(/壊変|崩壊|decay/g, "");
  const reverse = term.match(/^(\d+)-?([^\d-]+)$/);
  const forward = term.match(/^([^\d-]+)-?(\d+)$/);
  if (reverse || forward) {
    const name = reverse ? reverse[2] : forward![1];
    const mass = reverse ? reverse[1] : forward![2];
    return (elementNames.get(name) ?? name) + mass;
  }
  return elementNames.get(term) ?? term.replace(/([a-z])-(?=[a-z])/g, "$1");
}

export function matchesDecay(mode: MapDecayCode, query: string) {
  return decayTerms[mode].includes(query);
}

export function searchCatalogue(records: readonly MapRadionuclideRecord[], query: string) {
  if (!query) return [];
  const exact: MapRadionuclideRecord[] = [];
  const partial: MapRadionuclideRecord[] = [];
  for (const record of records) {
    const symbol = record[0].toLowerCase(), mass = String(record[1]);
    const id = symbol + mass;
    if (query === symbol || query === id || query === mass || matchesDecay(record[9], query)) {
      exact.push(record);
    } else if (/^\d+$/.test(query) ? mass.startsWith(query) :
      /\d/.test(query) ? id.startsWith(query) : !elementNames.has(query) && symbol.startsWith(query)) {
      partial.push(record);
    }
  }
  return [...exact, ...partial];
}
