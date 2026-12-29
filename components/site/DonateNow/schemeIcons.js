import {
  BankOutlined,
  BookOutlined,
  CalendarOutlined,
  ExperimentOutlined,
  EyeOutlined,
  GiftOutlined,
  HeartOutlined,
  MedicineBoxOutlined,
  ReadOutlined,
  ScissorOutlined,
  ShoppingOutlined,
  SmileOutlined,
  SolutionOutlined,
  TrophyOutlined,
  WalletOutlined,
} from "@ant-design/icons";

/**
 * The icon a scheme card shows when the admin hasn't uploaded one ("Card
 * Icon" in the Donate Now editor). Built-in schemes have their own; other
 * schemes get one from words in their name, else a heart.
 */
const ICONS_BY_ID = {
  "education-adoption-scheme": ReadOutlined,
  "educational-aid": BookOutlined,
  "educational-aid-professional": SolutionOutlined,
  "educate-orphan": SmileOutlined,
  "high-cost-education-scholarship": TrophyOutlined,
  "adopted-municipal-school": BankOutlined,
  "sewing-machine": ScissorOutlined,
  "ration-support": ShoppingOutlined,
  "life-saving-medical": HeartOutlined,
  "six-month-dialysis": CalendarOutlined,
  "medical-aid": MedicineBoxOutlined,
  "nayi-roshni": EyeOutlined,
  "dialysis-support": ExperimentOutlined,
  "payroll-giving": WalletOutlined,
};

const ICONS_BY_WORD = [
  [/dialysis/i, ExperimentOutlined],
  [/cataract|eye|vision|roshni/i, EyeOutlined],
  [/medic|health|hospital|surgery|patient/i, MedicineBoxOutlined],
  [/orphan|child/i, SmileOutlined],
  [/school|educat|scholar|student|study/i, BookOutlined],
  [/ration|food|meal|grocer/i, ShoppingOutlined],
  [/sew|tailor|stitch/i, ScissorOutlined],
  [/payroll|salary/i, WalletOutlined],
];

export function getSchemeIcon(purpose = {}) {
  const byId = ICONS_BY_ID[String(purpose?.id || "")];
  if (byId) return byId;
  const name = `${purpose?.cardTitle || ""} ${purpose?.name || ""}`;
  const match = ICONS_BY_WORD.find(([pattern]) => pattern.test(name));
  return match ? match[1] : HeartOutlined;
}

// The Other Amount card, which isn't one of the schemes.
export const OtherAmountIcon = GiftOutlined;
