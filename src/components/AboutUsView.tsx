import { useState } from 'react';
import {
  ArrowLeft,
  CalendarCheck,
  Clock,
  Mail,
  RefreshCw,
  Search,
  Shirt,
  Sparkles,
} from 'lucide-react';
import { useI18n } from './I18nContext';
import { KcisHeroMotifBackdrop, KcisLogo3MinimalistSymbol } from './KcisLogos';
import { DynamicOceanWaveDivider, ScrollReveal, useMotionPreferences } from './KcisMotion';
import {
  BRADY_PROPS,
  BeeManagerSvg,
  BradySlothSvg,
  DROPLET_PROPS,
  DropletSecretarySvg,
  type BradyHeldProp,
  type DropletHeldProp,
} from './Mascots';
import { OrcaMascotSvg } from './OrcaMascot';
import {
  MASCOT_OUTFIT_OPTIONS,
  getMascotOutfitOption,
  type MascotOutfit,
} from '../utils/mascotOutfit';

interface AboutUsViewProps {
  onReturnToCatalog: () => void;
  onOpenAiOffice: () => void;
  initialBradyProp: BradyHeldProp;
  initialDropletProp: DropletHeldProp;
  mascotOutfit: MascotOutfit;
  onChangeMascotOutfit: (next: MascotOutfit) => void;
}

const BRADY_PROP_LABELS: Record<BradyHeldProp, { zh: string; en: string }> = {
  'bottle-burgundy': { zh: '酒紅保溫瓶', en: 'Burgundy Bottle' },
  'bottle-navy': { zh: '深藍水壺', en: 'Navy Bottle' },
  'bottle-silver': { zh: '銀色水壺', en: 'Silver Bottle' },
  eraser: { zh: '橡皮擦', en: 'Eraser' },
  earbuds: { zh: '藍牙耳機盒', en: 'Earbuds Case' },
};

const DROPLET_PROP_LABELS: Record<DropletHeldProp, { zh: string; en: string }> = {
  pencil: { zh: '筆記鉛筆', en: 'Note Pencil' },
  phone: { zh: '十二鏡頭協尋手機', en: '12-Lens Scanner Phone' },
};

export function AboutUsView({
  onReturnToCatalog,
  onOpenAiOffice,
  initialBradyProp,
  initialDropletProp,
  mascotOutfit,
  onChangeMascotOutfit,
}: AboutUsViewProps) {
  const { tx } = useI18n();
  const { reducedMotion } = useMotionPreferences();
  const activeOutfitOption = getMascotOutfitOption(mascotOutfit);
  const [bradyPropIndex, setBradyPropIndex] = useState(() =>
    Math.max(0, BRADY_PROPS.indexOf(initialBradyProp))
  );
  const [dropletPropIndex, setDropletPropIndex] = useState(() =>
    Math.max(0, DROPLET_PROPS.indexOf(initialDropletProp))
  );

  const activeBradyProp = BRADY_PROPS[bradyPropIndex] ?? 'bottle-burgundy';
  const activeDropletProp = DROPLET_PROPS[dropletPropIndex] ?? 'phone';

  const cycleBradyProp = () => {
    setBradyPropIndex((idx) => (idx + 1) % BRADY_PROPS.length);
  };

  const cycleDropletProp = () => {
    setDropletPropIndex((idx) => (idx + 1) % DROPLET_PROPS.length);
  };

  return (
    <main id="top" className="flex-1">
      {/* Compact Academic Hero Banner */}
      <section className="kcis-hero-academic relative overflow-hidden px-4 pt-8 pb-10 sm:px-8 sm:pt-11 sm:pb-12">
        <KcisHeroMotifBackdrop
          className="absolute inset-0 h-full w-full"
          reducedMotion={reducedMotion}
        />
        <div className="relative z-10 mx-auto max-w-5xl">
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-display text-[11px] font-bold tracking-[0.16em] text-[#EAD17C] uppercase sm:text-xs">
                <span>Kang Chiao International School</span>
                <span aria-hidden="true" className="text-[#D4AF37]/70">
                  ·
                </span>
                <span className="tracking-normal text-white">
                  {tx('操作說明 · 學生指南', 'User Guide · Student Handbook')}
                </span>
              </p>
              <h1 className="mt-2.5 text-balance font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                {tx(
                  '操作說明・認識吉祥物夥伴',
                  'How to Use · Meet Our Mascots'
                )}
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#E7E5F2]">
                {tx(
                  '快速學會如何搜尋失物、使用 AI 辦公室照片協尋，並線上預約大下課領取與接收康橋校園信箱通知，順便認識陪伴大家找回失物的四位校園吉祥物！',
                  'Learn how to search for lost items, match photos in the AI Office, and reserve recess pickup with instant campus email notification—plus meet the four mascots here to help.'
                )}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onReturnToCatalog}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/30 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EAD17C]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{tx('返回失物列表', 'Back to Lost Items')}</span>
              </button>
              <button
                type="button"
                onClick={onOpenAiOffice}
                className="kcis-btn-secondary inline-flex items-center whitespace-nowrap rounded-lg bg-[#00868B] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#006F73] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                {tx('前往 AI 辦公室', 'Open AI Office')}
              </button>
            </div>
          </div>
        </div>
      </section>

      <DynamicOceanWaveDivider />

      <div className="mx-auto max-w-5xl space-y-12 px-4 py-8 pb-24 sm:px-8 sm:py-11 lg:pb-14">
        {/* Section 1: Student-Facing Usage Guide (學生操作說明) */}
        <section aria-labelledby="guide-usage-heading">
          <ScrollReveal className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFEB] pb-3.5">
            <div className="flex items-center gap-2.5">
              <KcisLogo3MinimalistSymbol interactive className="h-7 w-7 shrink-0" />
              <h2
                id="guide-usage-heading"
                className="font-display text-xl font-bold tracking-tight text-[#151C50] sm:text-2xl"
              >
                {tx('學生操作說明', 'How to Find & Claim Your Item')}
              </h2>
            </div>
            <p className="text-xs text-[#575C74]">
              {tx('三步驟找回失物，輕鬆完成預約領取', 'Find and claim your lost belongings in three easy steps')}
            </p>
          </ScrollReveal>

          {/* 3-Step Student Workflow */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <ScrollReveal className="rounded-2xl border border-[#E2DFEB] bg-white p-5 shadow-2xs">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F6EDF7] text-[#69056E]">
                  <Search className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-mono text-[11px] font-bold text-[#69056E]">STEP 01</p>
                  <h3 className="font-display text-base font-bold text-[#151C50]">
                    {tx('分類與編號搜尋', 'Browse & Search')}
                  </h3>
                </div>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#393D56]">
                {tx(
                  '在首頁選擇六大總分類與細分類，或直接輸入物品編號（例如 #2-1-1）與特徵關鍵字，就能快速篩選出可能的遺失物照片與資訊。',
                  'Pick a main category and subcategory on the home page, or enter an item code (e.g. #2-1-1) or keyword to quickly narrow down matching items.'
                )}
              </p>
            </ScrollReveal>

            <ScrollReveal
              delayMs={60}
              className="rounded-2xl border border-[#E2DFEB] bg-white p-5 shadow-2xs"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E6F4F4] text-[#00868B]">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-mono text-[11px] font-bold text-[#00868B]">STEP 02</p>
                  <h3 className="font-display text-base font-bold text-[#151C50]">
                    {tx('AI 辦公室文字／照片協尋', 'AI Text & Photo Match')}
                  </h3>
                </div>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#393D56]">
                {tx(
                  '不確定屬於哪一類時，打開右側「AI 辦公室」直接描述顏色與外觀特徵，或上傳相似照片，處長 Brady 與秘書小水滴會幫你找出最接近的失物編號。',
                  'Not sure which category fits? Open AI Office to describe your item or upload a reference photo—Director Brady and Secretary Droplet will highlight the closest matches.'
                )}
              </p>
            </ScrollReveal>

            <ScrollReveal
              delayMs={120}
              className="rounded-2xl border border-[#E2DFEB] bg-white p-5 shadow-2xs"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EEF1FA] text-[#151C50]">
                  <CalendarCheck className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-mono text-[11px] font-bold text-[#151C50]">STEP 03</p>
                  <h3 className="font-display text-base font-bold text-[#151C50]">
                    {tx('線上預約與校園信箱通知', 'Reserve & Campus Email Notice')}
                  </h3>
                </div>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#393D56]">
                {tx(
                  '確認是自己的物品後，點開卡片填入姓名、康橋學號（lsxxxxx 或 ljxxxxx）並選擇平日大下課時段送出，系統會立即寄送預約通知信至學校信箱（學號@stu.kcislk.ntpc.edu.tw）並通知老師！',
                  'Open your item card, enter your name and KCIS student ID (lsxxxxx or ljxxxxx), and pick a weekday recess slot—a confirmation notice is sent immediately to your campus email (ID@stu.kcislk.ntpc.edu.tw) and the teacher.'
                )}
              </p>
            </ScrollReveal>
          </div>

          {/* Student Pickup Reminders */}
          <ScrollReveal
            delayMs={140}
            className="mt-5 rounded-2xl border border-[#E2DFEB] bg-white p-5 shadow-2xs sm:p-6"
          >
            <div className="flex items-center gap-2 text-[#00868B]">
              <Clock className="h-4 w-4" />
              <p className="text-xs font-bold">
                {tx('同學領取貼心提醒', 'Helpful Pickup Reminders')}
              </p>
            </div>
            <ul className="mt-3 grid grid-cols-1 gap-2.5 text-sm leading-relaxed text-[#393D56] sm:grid-cols-2">
              <li>
                <strong className="font-semibold text-[#151C50]">
                  {tx('大下課領取時段：', 'Recess Pickup Hours: ')}
                </strong>
                {tx(
                  '平日上午大下課（09:45–10:05）與下午大下課（14:50–15:05），週末與假日不開放。',
                  'Weekdays during Morning Recess (09:45–10:05) and Afternoon Recess (14:50–15:05); weekends and holidays excluded.'
                )}
              </li>
              <li>
                <strong className="font-semibold text-[#151C50]">
                  {tx('提前預約與領取核對：', 'Book Ahead & Pickup Check: ')}
                </strong>
                {tx(
                  '請至少提前一天預約（最遠可選二個月內），領取時記下物品編號前往學務處生輔組核對即可。',
                  'Book at least 1 day in advance (up to 2 months ahead) and note the item code when picking up at the Student Affairs Office.'
                )}
              </li>
              <li>
                <strong className="font-semibold text-[#151C50]">
                  {tx('校園信箱預約通知：', 'Campus Email Notification: ')}
                </strong>
                {tx(
                  '預約僅接受有效的 ls／lj 開頭五碼學號，送出後系統會自動寄送預約通知信至「學號@stu.kcislk.ntpc.edu.tw」，若非本人申請可立刻發現並回報撤回。',
                  'Only valid ls/lj + 5-digit student IDs are accepted; an automatic notice is sent to your campus inbox right away so you can immediately report any unauthorized booking.'
                )}
              </li>
              <li>
                <strong className="font-semibold text-[#151C50]">
                  {tx('找不到已下架的舊物品？', 'Looking for an Older Item? ')}
                </strong>
                {tx(
                  '首頁清單為了保持整潔可能會隱藏較久或已被預約的物品，只要直接輸入編號或使用分類篩選／AI 辦公室，依然可以查詢得到！',
                  'Older or reserved items may be hidden from the default feed to keep it tidy, but you can still locate them via search filters or the AI Office.'
                )}
              </li>
            </ul>
          </ScrollReveal>
        </section>

        {/* Section 2: Mascot Team Showcase (吉祥物介紹) */}
        <section aria-labelledby="guide-mascots-heading">
          <ScrollReveal className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFEB] pb-3.5">
            <div className="flex items-center gap-2.5">
              <KcisLogo3MinimalistSymbol interactive className="h-7 w-7 shrink-0" />
              <h2
                id="guide-mascots-heading"
                className="font-display text-xl font-bold tracking-tight text-[#151C50] sm:text-2xl"
              >
                {tx('吉祥物介紹', 'Meet Our Mascots')}
              </h2>
            </div>
            <p className="text-xs text-[#575C74]">
              {tx(activeOutfitOption.taglineZh, activeOutfitOption.taglineEn)}
            </p>
          </ScrollReveal>

          {/* Exclusive Mascot Wardrobe Switcher (only available on 操作說明 page; resets to Basic on reload) */}
          <ScrollReveal className="mb-6 rounded-2xl border border-[#E2DFEB] bg-white p-4 shadow-2xs sm:p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[#69056E]">
                  <Shirt className="h-4 w-4 shrink-0" />
                  <h3 className="font-display text-sm font-bold text-[#151C50] sm:text-base">
                    {tx('吉祥物時裝', 'Mascot Wardrobe')}
                  </h3>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#575C74]">
                  {tx(
                    '在此頁切換吉祥物服裝後，AI 辦公室也會同步換裝；每次重新開啟網站都會恢復預設的「基本服」。',
                    'Switch mascot outfits here to update both this showcase and the AI Office during your visit; reopening the site always resets to Basic.'
                  )}
                </p>
              </div>

              <div
                role="group"
                aria-label={tx('選擇吉祥物時裝', 'Choose mascot outfit')}
                data-testid="mascot-wardrobe-switcher"
                className="flex shrink-0 flex-wrap items-center gap-1 rounded-xl bg-[#F4F2F8] p-1"
              >
                {MASCOT_OUTFIT_OPTIONS.map((option) => {
                  const isActive = mascotOutfit === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => onChangeMascotOutfit(option.id)}
                      aria-pressed={isActive}
                      data-outfit-option={option.id}
                      className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#69056E] ${
                        isActive
                          ? 'bg-[#151C50] text-white shadow-xs'
                          : 'text-[#393D56] hover:bg-white hover:text-[#151C50]'
                      }`}
                    >
                      {tx(option.labelZh, option.labelEn)}
                    </button>
                  );
                })}
              </div>
            </div>
          </ScrollReveal>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* 1. Director Brady */}
            <ScrollReveal className="flex flex-col overflow-hidden rounded-2xl border border-[#DCEADF] bg-white shadow-2xs">
              <div className="relative flex h-56 flex-col items-center justify-center bg-gradient-to-b from-[#EDF9F2] via-[#F5FCF8] to-[#FFFFFF] px-4 pt-4 pb-2">
                <BradySlothSvg
                  key={`guide-brady-${mascotOutfit}`}
                  className="h-44 w-44"
                  heldProp={activeBradyProp}
                  tiltDeg={-4.5}
                  outfit={mascotOutfit}
                />
                <button
                  type="button"
                  onClick={cycleBradyProp}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-[#B7DFC9] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F7640] transition-colors hover:bg-[#EDF9F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>
                    {tx(
                      `懷中失物：${BRADY_PROP_LABELS[activeBradyProp].zh}`,
                      `Holding: ${BRADY_PROP_LABELS[activeBradyProp].en}`
                    )}
                  </span>
                </button>
              </div>
              <div className="flex flex-1 flex-col border-t border-[#E6EFE9] p-5 sm:p-6">
                <p className="text-xs font-semibold text-[#0F7640]">
                  {mascotOutfit === 'tech'
                    ? tx('失物招領處處長 · 樹懶綠未來科技裝甲', 'Lost & Found Director · Emerald Tech Suit')
                    : mascotOutfit === 'orca-onesie'
                      ? tx('失物招領處處長 · 康橋虎鯨布偶裝', 'Lost & Found Director · KCIS Orca Onesie')
                      : tx('失物招領處處長 · 樹懶綠 L&F 帽T', 'Lost & Found Director · Emerald Green L&F Hoodie')}
                </p>
                <h3 className="mt-1 font-display text-lg font-bold text-[#151C50]">
                  {tx('處長 Brady（樹懶）', 'Director Brady the Sloth')}
                </h3>
                <p className="mt-2.5 flex-1 text-sm leading-relaxed text-[#393D56]">
                  {mascotOutfit === 'tech'
                    ? tx(
                        '換上「樹懶綠」金邊未來科技裝甲與發光反應爐，依然瞇著眼悠哉打瞌睡、懷裡緊抱同學遺落的水壺或耳機盒。科技感滿分，卻同樣是最溫暖可靠的失物招領處長！',
                        'Equipped in his emerald-and-gold futuristic tech armor with a glowing chest reactor, Brady still dozes off peacefully while guarding lost water bottles and earbuds.'
                      )
                    : mascotOutfit === 'orca-onesie'
                      ? tx(
                          '穿上毛茸茸的康橋虎鯨連身布偶裝，頭頂立著小背鰭、背後還有俏皮虎鯨尾鰭！窩在溫暖的虎鯨連帽裡打瞌睡，懷中依然緊抱著同學遺落的物品。',
                          'Tucked into a cozy Kang Chiao Orca plushie onesie complete with a soft dorsal fin hood and plush tail fluke, Brady naps warmly while hugging lost campus items.'
                        )
                      : tx(
                          '穿著最喜歡的「樹懶綠」L&F 帽T、總是瞇著眼打瞌睡，懷裡隨時緊緊抱著同學遺落的水壺、橡皮擦或藍牙耳機盒。雖然動作慢半拍，卻是最溫暖可靠的失物招領處長，幫每一位焦急的同學守住遺失物。',
                          'Cozy in his signature emerald-green L&F hoodie, Brady is always half-asleep while hugging a lost water bottle, eraser, or earbuds case. He may move at a sloth’s pace, but he’s the warmest, most reliable guardian in the office.'
                        )}
                </p>
                <p className="mt-4 border-t border-[#ECE9F2] pt-3 text-xs text-[#575C74]">
                  {tx(
                    '負責任務：坐鎮 AI 辦公室、協助判斷失物特徵並給予同學溫暖回應',
                    'Campus Role: Anchors the AI Office, matches item clues, and greets students'
                  )}
                </p>
              </div>
            </ScrollReveal>

            {/* 2. Secretary Droplet */}
            <ScrollReveal
              delayMs={60}
              className="flex flex-col overflow-hidden rounded-2xl border border-[#F2DCE0] bg-white shadow-2xs"
            >
              <div className="relative flex h-56 flex-col items-center justify-center bg-gradient-to-b from-[#FEF1F2] via-[#FFF7F8] to-[#FFFFFF] px-4 pt-4 pb-2">
                <DropletSecretarySvg
                  key={`guide-droplet-${mascotOutfit}`}
                  className="h-40 w-40"
                  heldProp={activeDropletProp}
                  tiltDeg={6}
                  outfit={mascotOutfit}
                />
                <button
                  type="button"
                  onClick={cycleDropletProp}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-[#F5C2C9] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#B91C1C] transition-colors hover:bg-[#FEF1F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>
                    {tx(
                      `手拿道具：${DROPLET_PROP_LABELS[activeDropletProp].zh}`,
                      `Holding: ${DROPLET_PROP_LABELS[activeDropletProp].en}`
                    )}
                  </span>
                </button>
              </div>
              <div className="flex flex-1 flex-col border-t border-[#F4E6E8] p-5 sm:p-6">
                <p className="text-xs font-semibold text-[#B91C1C]">
                  {mascotOutfit === 'tech'
                    ? tx('AI 辦公室秘書 · 水滴紅未來科技裝甲', 'AI Office Secretary · Crimson Tech Suit')
                    : mascotOutfit === 'orca-onesie'
                      ? tx('AI 辦公室秘書 · 康橋虎鯨布偶裝', 'AI Office Secretary · KCIS Orca Onesie')
                      : tx('AI 辦公室秘書 · 水滴紅星星巫師帽', 'AI Office Secretary · Crimson Red Star Wizard Hat')}
                </p>
                <h3 className="mt-1 font-display text-lg font-bold text-[#151C50]">
                  {tx('秘書小水滴', 'Secretary Droplet')}
                </h3>
                <p className="mt-2.5 flex-1 text-sm leading-relaxed text-[#393D56]">
                  {mascotOutfit === 'tech'
                    ? tx(
                        '換上「水滴紅」金邊科技戰甲與全息星冠頭盔，胸前亮起迷你青藍核心，手上的筆記鉛筆與十二鏡頭手機全面升級，瞬間掃描比對失物線索！',
                        'Wearing her crimson-and-gold futuristic tech armor and star-crest visor helm with a glowing chest core, Secretary Droplet scans photos and decodes clues at high speed.'
                      )
                    : mascotOutfit === 'orca-onesie'
                      ? tx(
                          '套上圓滾滾的康橋虎鯨連身布偶裝，揮舞著軟萌小鰭袖子做筆記、舉起十二鏡頭手機拍照協尋，從虎鯨連帽裡露出招牌的燦爛大笑臉！',
                          'Wrapped in a plump Kang Chiao Orca plushie onesie with cute flipper sleeves, she waves her pencil or 12-lens phone with her signature bright aqua smile.'
                        )
                      : tx(
                          '處長 Brady 最得力的貼身秘書！帶著招牌的清澈水藍色大笑臉，戴上亮眼的「水滴紅」三顆星巫師帽。無論是揮舞鉛筆迅速做筆記，還是舉起十二鏡頭手機幫忙看照片，都能在第一時間讀懂處長心思並回報搜尋結果。',
                          'Director Brady’s energetic right-hand secretary! With her bright aqua smile and signature crimson-red three-star wizard hat, she jots down clues with her pencil or scans photos on her playful 12-lens smartphone to turn hints into fast matches.'
                        )}
                </p>
                <p className="mt-4 border-t border-[#ECE9F2] pt-3 text-xs text-[#575C74]">
                  {tx(
                    '負責任務：即時解讀處長心思、比對失物照片與傳達搜尋結果',
                    'Campus Role: Translates Brady’s sleepy thoughts, compares photos, and shares matches'
                  )}
                </p>
              </div>
            </ScrollReveal>

            {/* 3. Manager Bee — NO patrol vest in basic mode! */}
            <ScrollReveal
              delayMs={100}
              className="flex flex-col overflow-hidden rounded-2xl border border-[#DCE7FA] bg-white shadow-2xs"
            >
              <div className="relative flex h-56 flex-col items-center justify-center bg-gradient-to-b from-[#EFF6FF] via-[#F7FAFF] to-[#FFFFFF] px-4 py-4">
                <BeeManagerSvg
                  key={`guide-bee-${mascotOutfit}`}
                  className="h-36 w-44"
                  facing="right"
                  tiltDeg={6}
                  outfit={mascotOutfit}
                />
              </div>
              <div className="flex flex-1 flex-col border-t border-[#E6EEFA] p-5 sm:p-6">
                <p className="text-xs font-semibold text-[#1D4ED8]">
                  {mascotOutfit === 'tech'
                    ? tx('失物協尋管理員 · 蜜蜂藍未來科技裝甲', 'Lost Item Patrol · Cobalt Tech Flight Armor')
                    : mascotOutfit === 'orca-onesie'
                      ? tx('失物協尋管理員 · 康橋虎鯨布偶裝', 'Lost Item Patrol · KCIS Orca Onesie')
                      : tx('失物協尋管理員 · 經典黃身 × 蜜蜂藍配件', 'Lost Item Patrol · Classic Yellow × Cobalt-Blue Gear')}
                </p>
                <h3 className="mt-1 font-display text-lg font-bold text-[#151C50]">
                  {tx('管理員蜜蜂', 'Manager Bee')}
                </h3>
                <p className="mt-2.5 flex-1 text-sm leading-relaxed text-[#393D56]">
                  {mascotOutfit === 'tech'
                    ? tx(
                        '換上「蜜蜂藍」流線科技飛行裝甲、全息護目鏡與青藍電漿推進器！以超高速在失物清單之間低空巡航，精準鎖定每一組相符的物品編號。',
                        'Outfitted in cobalt-and-gold futuristic flight armor, holographic HUD visor, and cyan plasma thrusters, Manager Bee sweeps the catalog at top speed.'
                      )
                    : mascotOutfit === 'orca-onesie'
                      ? tx(
                          '穿起可愛的康橋虎鯨布偶裝，兩根觸角從虎鯨頭套頂端俏皮冒出，背後依舊背著藍色噴射背包與招牌冷靜一字嘴，帥萌兼備地在空中巡邏！',
                          'Zipped into a chunky Kang Chiao Orca onesie with his antennae poking cleanly out the hood and his blue jetpack strapped on back, he patrols overhead with deadpan style.'
                        )
                      : tx(
                          '保有經典金黃色與深色條紋的胖胖蜜蜂身體，搭配帥氣的「蜜蜂藍」藍框墨鏡、藍色噴射背包與藍色觸角珠！掛著冷靜的一字嘴在辦公室空中高速巡邏，專門幫忙鎖定失物編號與帶路尋找遺失物品。',
                          'Keeping his classic golden-yellow striped bee body paired with cobalt-blue framed sunglasses, matching blue jetpack, and blue antenna tips, Manager Bee zips overhead with a cool deadpan expression to pinpoint item codes fast.'
                        )}
                </p>
                <p className="mt-4 border-t border-[#ECE9F2] pt-3 text-xs text-[#575C74]">
                  {tx(
                    '負責任務：在失物清單中快速巡邏、幫忙定位相符物品編號',
                    'Campus Role: Patrols the catalog and helps students pinpoint matching item codes'
                  )}
                </p>
              </div>
            </ScrollReveal>

            {/* 4. KCIS Orca — Classic Natural Unarmored Mascot */}
            <ScrollReveal
              delayMs={140}
              className="flex flex-col overflow-hidden rounded-2xl border border-[#D8ECEC] bg-white shadow-2xs"
            >
              <div className="relative flex h-56 flex-col items-center justify-center bg-gradient-to-b from-[#E8F6F6] via-[#F4FAFA] to-[#FFFFFF] px-4 py-4">
                <OrcaMascotSvg
                  variant="hero"
                  className="h-44 w-60"
                  animated={!reducedMotion}
                />
              </div>
              <div className="flex flex-1 flex-col border-t border-[#E4F0F0] p-5 sm:p-6">
                <p className="text-xs font-semibold text-[#007478]">
                  {mascotOutfit === 'orca-onesie'
                    ? tx('康橋校園代表吉祥物 · 虎鯨布偶裝靈感本尊', 'Official Campus Spirit · Original Orca Inspiration')
                    : tx('康橋校園代表吉祥物 · 經典自然原色', 'Official Campus Spirit · Classic Natural Look')}
                </p>
                <h3 className="mt-1 font-display text-lg font-bold text-[#151C50]">
                  {tx('康橋虎鯨（KCIS Orca）', 'KCIS Orca')}
                </h3>
                <p className="mt-2.5 flex-1 text-sm leading-relaxed text-[#393D56]">
                  {mascotOutfit === 'orca-onesie'
                    ? tx(
                        '正是大家今天換上「虎鯨布偶裝」的靈感本尊！身為康橋國際學校最具代表性的經典虎鯨，始終保持自然自在的黑白流線姿態，開心帶著換上虎鯨裝的夥伴們陪大家找回失物。',
                        'The original inspiration behind everyone’s matching Orca onesies! Gliding naturally in classic navy-black and crisp white, KCIS Orca leads the dressed-up team in cheering students on.'
                      )
                    : tx(
                        '代表康橋國際學校精神的經典虎鯨，無論夥伴們換上什麼服裝，始終以最自然自在的黑白流線姿態乘風破浪！在首頁搜尋台與 AI 辦公室底部陪伴每位同學，點擊它還會元氣滿滿地向你打招呼。',
                        'Kang Chiao’s iconic campus spirit always glides naturally through ocean waves in classic navy-black and crisp white! KCIS Orca welcomes students at the search desk and cheers them on whenever clicked.'
                      )}
                </p>
                <p className="mt-4 border-t border-[#ECE9F2] pt-3 text-xs text-[#575C74]">
                  {tx(
                    '負責任務：迎接每位來訪的康橋同學、串聯搜尋站與互動加油打氣',
                    'Campus Role: Welcomes visiting students at the search desk with friendly greetings'
                  )}
                </p>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* Section 3: Contact & Feedback */}
        <ScrollReveal className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#E2DFEB] bg-white p-6 shadow-2xs sm:flex-row sm:items-center sm:p-7">
          <div>
            <p className="text-xs font-semibold text-[#00868B]">
              {tx('建議與聯絡', 'Feedback & Contact')}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-[#151C50]">
              {tx('有任何問題或想法，歡迎與我們聯繫', 'Have questions or ideas for the platform?')}
            </h3>
            <p className="mt-1 text-sm text-[#575C74]">
              {tx(
                '如果在使用失物查詢、預約領取或 AI 辦公室時遇到任何問題，歡迎透過下方信箱聯繫。',
                'Reach out anytime if you have feedback on item lookup, pickup reservations, or the AI Office.'
              )}
            </p>
          </div>
          <a
            href="mailto:ls15086@stu.kcislk.ntpc.edu.tw"
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[#D6D2E4] bg-[#F8F7FA] px-4 py-2.5 font-mono text-xs font-semibold text-[#151C50] transition-colors hover:border-[#69056E] hover:bg-[#F6EDF7] hover:text-[#69056E]"
          >
            <Mail className="h-4 w-4 text-[#69056E]" />
            <span>ls15086@stu.kcislk.ntpc.edu.tw</span>
          </a>
        </ScrollReveal>
      </div>
    </main>
  );
}
