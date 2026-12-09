// 天気（気象庁の予報）
// ▼ 最初に表示する地域です。あとから画面の「外観」→「天気の地域」でも変更できます。
//   office = 府県予報区のコード、area = その中の地域のコード、name = 画面に出す地域名
export const weatherDefault = {name:"新潟市（下越）", office:"150000", area:"150010"};

// 気象庁の府県予報区（58区分）
export const OFFICES = [
  ["011000","宗谷地方"],["012000","上川・留萌地方"],["013000","網走・北見・紋別地方"],["014030","十勝地方"],["014100","釧路・根室地方"],["015000","胆振・日高地方"],["016000","石狩・空知・後志地方"],["017000","渡島・檜山地方"],
  ["020000","青森県"],["030000","岩手県"],["040000","宮城県"],["050000","秋田県"],["060000","山形県"],["070000","福島県"],
  ["080000","茨城県"],["090000","栃木県"],["100000","群馬県"],["110000","埼玉県"],["120000","千葉県"],["130000","東京都"],["140000","神奈川県"],
  ["150000","新潟県"],["160000","富山県"],["170000","石川県"],["180000","福井県"],["190000","山梨県"],["200000","長野県"],["210000","岐阜県"],["220000","静岡県"],["230000","愛知県"],["240000","三重県"],
  ["250000","滋賀県"],["260000","京都府"],["270000","大阪府"],["280000","兵庫県"],["290000","奈良県"],["300000","和歌山県"],
  ["310000","鳥取県"],["320000","島根県"],["330000","岡山県"],["340000","広島県"],["350000","山口県"],
  ["360000","徳島県"],["370000","香川県"],["380000","愛媛県"],["390000","高知県"],
  ["400000","福岡県"],["410000","佐賀県"],["420000","長崎県"],["430000","熊本県"],["440000","大分県"],["450000","宮崎県"],["460040","奄美地方"],["460100","鹿児島県（奄美地方除く）"],
  ["471000","沖縄本島地方"],["472000","大東島地方"],["473000","宮古島地方"],["474000","八重山地方"]
];
// 十勝と奄美は、気象庁のデータでは隣の予報区のファイルに含まれます。
const FILE_FOR = {"014030":"014100","460040":"460100"};
const STORE = "desk-weather";
const code = v => typeof v === "string" && /^\d{6}$/.test(v);
const fileOf = office => FILE_FOR[office] || office;
const jstDay = v => new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tokyo"}).format(new Date(v));

export const forecastLink = office => "https://www.jma.go.jp/bosai/forecast/#area_type=offices&area_code=" + fileOf(office);

export function currentWeather() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved && code(saved.office) && code(saved.area) && typeof saved.name === "string" && saved.name.trim())
      return {name:saved.name.trim().slice(0,12), office:saved.office, area:saved.area};
  } catch {}
  return {...weatherDefault};
}
export function saveWeather(place) { localStorage.setItem(STORE, JSON.stringify(place)); }
export function resetWeather() { localStorage.removeItem(STORE); }

// 府県名と地域名から、短い表示名を作る（例：兵庫県＋南部 → 兵庫南部）
export function suggestName(officeName, areaName) {
  const pref = officeName.replace(/（.*）/, "").replace(/(都|府|県)$/, "");
  if (/地方$/.test(officeName) || areaName.includes(pref)) return areaName;
  return pref + areaName;
}

async function forecast(office) {
  const res = await fetch("https://www.jma.go.jp/bosai/forecast/data/forecast/" + fileOf(office) + ".json", {signal:AbortSignal.timeout(10000)});
  if (!res.ok) throw Error("forecast " + res.status);
  return (await res.json())[0].timeSeries[0];
}
// 選んだ府県予報区に含まれる地域の一覧
export async function areasOf(office) {
  const series = await forecast(office);
  let areas = series.areas.map(a => ({code:a.area.code, name:a.area.name}));
  if (FILE_FOR[office]) areas = areas.filter(a => a.code === office);
  return areas;
}
const short = desc => desc.startsWith("晴") ? "晴れ" : desc.startsWith("くも") ? "くもり" : desc.startsWith("雨") ? "雨" : desc.startsWith("雪") ? "雪" : desc.slice(0, 5);

// ヘッダーの天気リンクを更新する。成功したら true
export async function refreshWeather(link = document.getElementById("weather")) {
  const place = currentWeather();
  link.href = forecastLink(place.office);
  try {
    const series = await forecast(place.office);
    const today = jstDay(Date.now());
    const idx = series.timeDefines.findIndex(v => jstDay(v) === today);
    const area = series.areas.find(a => a.area.code === place.area);
    if (idx < 0 || !area?.weathers?.[idx]) throw Error("no forecast");
    const desc = area.weathers[idx].replace(/\s+/g, "");
    if (currentWeather().area !== place.area) return false;
    link.textContent = place.name + "　" + short(desc);
    link.title = "気象庁予報 · " + desc;
    return true;
  } catch {
    if (currentWeather().area !== place.area) return false;
    link.textContent = place.name + "の天気 ↗";
    link.title = "気象庁で予報を確認";
    return false;
  }
}

// 「外観」画面の「天気の地域」
export function setupWeatherSettings() {
  const $ = id => document.getElementById(id);
  const officeSelect = $("weatherOffice"), areaSelect = $("weatherArea"), nameInput = $("weatherName");
  const preview = $("weatherPreview"), status = $("weatherStatus"), save = $("weatherSave");
  if (!officeSelect) return;
  officeSelect.replaceChildren(...OFFICES.map(([value, label]) => new Option(label, value)));
  let request = 0, nameEdited = false;
  const officeName = () => OFFICES.find(([v]) => v === officeSelect.value)?.[1] || "";
  async function loadAreas(selected) {
    const ticket = ++request;
    preview.href = forecastLink(officeSelect.value);
    areaSelect.disabled = true; save.disabled = true;
    areaSelect.replaceChildren(new Option("読み込み中…", ""));
    status.textContent = "";
    try {
      const areas = await areasOf(officeSelect.value);
      if (ticket !== request) return;
      if (!areas.length) throw Error();
      areaSelect.replaceChildren(...areas.map(a => new Option(a.name, a.code)));
      if (selected && areas.some(a => a.code === selected)) areaSelect.value = selected;
      areaSelect.disabled = false; save.disabled = false;
      if (!nameEdited) nameInput.value = suggestName(officeName(), areaSelect.selectedOptions[0].text);
    } catch {
      if (ticket !== request) return;
      areaSelect.replaceChildren(new Option("読み込めませんでした", ""));
      status.textContent = "気象庁のデータを読み込めませんでした。通信を確認して、もう一度選んでください。";
    }
  }
  function fill() {
    const place = currentWeather();
    officeSelect.value = OFFICES.some(([v]) => v === place.office) ? place.office : weatherDefault.office;
    nameInput.value = place.name; nameEdited = true;
    loadAreas(place.area);
  }
  officeSelect.onchange = () => { nameEdited = false; loadAreas(); };
  areaSelect.onchange = () => { if (!nameEdited) nameInput.value = suggestName(officeName(), areaSelect.selectedOptions[0].text); };
  nameInput.oninput = () => { nameEdited = true; };
  save.onclick = async () => {
    const name = nameInput.value.trim() || suggestName(officeName(), areaSelect.selectedOptions[0]?.text || "");
    if (!areaSelect.value) { status.textContent = "地域を選んでください。"; return; }
    saveWeather({name:name.slice(0, 12), office:officeSelect.value, area:areaSelect.value});
    nameInput.value = name.slice(0, 12); nameEdited = true;
    status.textContent = "保存しました。予報を読み込んでいます…";
    const ok = await refreshWeather();
    status.textContent = ok ? "保存しました。上部に「" + $("weather").textContent + "」と表示されています。" : "保存しました。予報を取得できないときは、上部の地域名から気象庁のページを開けます。";
    document.dispatchEvent(new Event("deskweather"));
  };
  $("weatherReset").onclick = () => { resetWeather(); fill(); refreshWeather(); status.textContent = "最初の地域に戻しました。"; };
  $("appearance").addEventListener("click", fill);
}
