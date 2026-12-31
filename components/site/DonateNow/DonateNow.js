"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useDialogFocus } from "@/components/common/useDialogFocus";
import { Col, Row, Select, notification } from "antd";
import {
  AppstoreOutlined,
  ArrowRightOutlined,
  HeartFilled,
  HeartOutlined,
  UpOutlined,
  WalletOutlined,
} from "@ant-design/icons";
import styled, { createGlobalStyle } from "styled-components";
import {
  FullWidthBackground,
  getColor,
  getSmallButtonFill,
  getTextColor,
  MainTitle,
  PageContainer,
  SubTitle,
} from "@/styles/Theme";
import { renderHighlightedTitle } from "@/components/site/HighlightedTitle";
import { OtherAmountIcon, getSchemeIcon } from "./schemeIcons";
import {
  hasWords,
  isValidCity,
  isValidEmail,
  isValidIndianMobile,
  isValidName,
  isValidPan,
  isValidPhone,
  isValidPincode,
  isValidRegion,
  cleanMobileInput,
  normalizeText,
  toDigits,
  WORDS_ERROR,
} from "@/lib/formValidation";
import {
  applyPanAmountRule,
  canChangeQuantity,
  computePurposeAmount,
  DONATE_NOW_BASE_FIELDS,
  DONATE_NOW_FIGMA_PURPOSE_ORDER,
  DONATE_NOW_OTHER_PURPOSE_ID,
  DONATION_CATEGORY_OPTIONS,
  getDefaultDonateNowPurposes,
  getPurposeRuleState,
  getStartingQuantity,
  getQuantityFieldLabel,
  isSchemeNonZakatOnly,
  isSchemeShownForType,
  MAX_ONLINE_DONATION_AMOUNT,
  MAX_SCHEME_QUANTITY,
  normalizeDonateNowConfig,
  PAN_REQUIRED_MESSAGE,
  PAN_REQUIRED_VERIFY_MESSAGE,
  PURPOSE_ID_ALIASES,
} from "@/lib/donateNowConfig";
import { applyTrustedSchemePrices } from "@/lib/donations/trustedSchemePrices";
import { joinCategories } from "@/lib/donations/categoryBreakdown";
import {
  cartKey,
  parseCartKey,
  restorePreviousSchemes,
  sameCart,
} from "@/lib/donations/donationCart";
import DonationSuccessPanel from "@/components/donations/DonationSuccessPanel";
import useCheckOnLeave, { showIn } from "@/components/common/useCheckOnLeave";

function resolveColor(key, fallback) {
  const colorKey = String(key ?? "").trim();
  return colorKey ? getColor(colorKey) : fallback;
}

/**
 * Restricts what can be typed into the fields whose format is fixed.
 *
 * A PAN accepts letters and digits only and is upper-cased, because the PAN
 * format check is case-sensitive and a donor typing lowercase would otherwise
 * see "valid PAN" while their own eyes read something else. Mobile and pincode
 * keep digits only, and a mobile loses its +91 or 0.
 */
function sanitizeFieldInput(key, rawValue) {
  const value = String(rawValue ?? "");
  if (key === "pan") {
    return value.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 10);
  }
  if (key === "mobile") return cleanMobileInput(value);
  if (key === "pincode") return value.replace(/\D/g, "").slice(0, 6);
  return value;
}

function getFieldDefaultValue(fieldConfig) {
  if (
    fieldConfig?.defaultValue != null &&
    String(fieldConfig.defaultValue).trim()
  ) {
    return String(fieldConfig.defaultValue);
  }
  if (fieldConfig?.key === "studentsCount") {
    return "1";
  }
  return "";
}

function getInitialFieldValues(fieldConfigMap) {
  const values = {};
  DONATE_NOW_BASE_FIELDS.forEach((fieldDef) => {
    const config = fieldConfigMap[fieldDef.key] || fieldDef;
    values[fieldDef.key] = getFieldDefaultValue(config);
  });
  return values;
}

function asNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function formatInr(value) {
  const num = asNumber(value);
  if (!num) return "";
  // Whole rupees as they are, paise with both digits: ₹500, ₹60,052.50.
  return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(num) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

// A domed building for Zakat, as in the approved mockup. antd has no such icon.
function ZakatIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 3v2.5" />
      <path d="M6 12a6 6 0 0 1 12 0" />
      <path d="M4 21v-9h16v9" />
      <path d="M10 21v-4a2 2 0 0 1 4 0v4" />
    </svg>
  );
}

// The card for a typed amount. Stored as the Other Donation scheme.
const OTHER_AMOUNT_LABEL = "Other Amount";

function OtherAmountInput({ prefix = "₹", size, ...inputProps }) {
  return (
    <OtherAmountField $small={size === "small"}>
      <span aria-hidden="true">{prefix}</span>
      <input type="text" autoComplete="off" {...inputProps} />
    </OtherAmountField>
  );
}

const DONATION_TYPE_ICONS = {
  Zakat: ZakatIcon,
  "Non-Zakat": HeartOutlined,
  "Interest Money": WalletOutlined,
  Other: AppstoreOutlined,
};

// What the phone or browser can fill in by itself.
const AUTOFILL = {
  name: "name",
  email: "email",
  mobile: "tel",
  address: "street-address",
  city: "address-level2",
  state: "address-level1",
  country: "country-name",
  pincode: "postal-code",
  pan: "off",
};

// Characters a mobile field takes before cleaning: "(+91) 98765 43210".
const MOBILE_TYPED_LENGTH = 20;

function isSelectField(fieldConfig) {
  return (
    fieldConfig?.inputType === "select" && Array.isArray(fieldConfig?.options)
  );
}

function getFieldValidationError(fieldKey, value, fieldConfig, required, selectedPurpose) {
  const normalized = normalizeText(value);
  const effectiveLabel =
    fieldKey === "studentsCount"
      ? getQuantityFieldLabel(selectedPurpose)
      : fieldConfig?.label || fieldKey;
  if (required && !normalized) {
    return fieldKey === "pan"
      ? PAN_REQUIRED_MESSAGE
      : `${effectiveLabel} is required`;
  }
  if (!normalized) return "";

  // These are checked by field, whatever validation the page was saved
  // with: older saves have "none" for city and "number" for pincode. The
  // payment route applies the same rules.
  if (fieldKey === "mobile") {
    return isValidIndianMobile(normalized)
      ? ""
      : "Please enter a valid 10-digit mobile number starting with 6, 7, 8 or 9";
  }
  if (fieldKey === "pincode") {
    return isValidPincode(normalized) ? "" : "Please enter a valid 6-digit pincode (it can't start with 0)";
  }
  if (fieldKey === "address" || fieldKey === "note") {
    return hasWords(normalized) ? "" : WORDS_ERROR;
  }
  if (fieldKey === "city") {
    return isValidCity(normalized) ? "" : "Please enter a city name without numbers";
  }
  if (fieldKey === "state" || fieldKey === "country") {
    return isValidRegion(normalized) ? "" : `Please enter a ${fieldKey} name without numbers`;
  }

  const validation = String(fieldConfig?.validation || "").toLowerCase();
  if (validation === "email" && !isValidEmail(normalized)) {
    return "Please enter a valid email address";
  }
  if (validation === "phone" && !isValidPhone(normalized, 10, 10)) {
    return "Please enter a valid 10-digit mobile number";
  }
  if (validation === "pan" && !isValidPan(normalized)) {
    return "Please enter a valid PAN (e.g. ABCDE1234F)";
  }
  if (validation === "pincode" && !isValidPincode(normalized)) {
    return "Please enter a valid 6-digit pincode";
  }
  if (validation === "name" && !isValidName(normalized)) {
    return "Name should contain alphabets only";
  }
  if (validation === "number" && !/^\d+$/.test(toDigits(normalized))) {
    return "Please enter a valid number";
  }
  if (validation === "donationcategory" || fieldKey === "donationCategory") {
    if (required && !normalized) {
      return "Please select a donation category";
    }
  }
  if (validation === "amount") {
    const amount = Number(normalized);
    if (!Number.isFinite(amount) || amount <= 0) {
      return "Please enter a valid amount";
    }
  }
  if (validation === "lookup") {
    const isEmailInput = normalized.includes("@");
    if (isEmailInput && !isValidEmail(normalized)) {
      return "Please enter a valid email";
    }
    if (!isEmailInput) {
      const lookupDigits = toDigits(normalized);
      if (lookupDigits.length < 10 || lookupDigits.length > 15) {
        return "Please enter a valid mobile number";
      }
    }
  }
  return "";
}

/**
 * The purpose rule snapshot is stored for audit, but the purpose's own `id`
 * (Purpose ID) must never be persisted. Rebuild the object without it.
 */
function stripPurposeId(purpose) {
  if (!purpose || typeof purpose !== "object" || Array.isArray(purpose)) return {};
  const { id: _omittedPurposeId, ...rest } = purpose;
  return rest;
}

function normalizeAdditionalFieldValue(fieldType, value) {
  if (fieldType === "number") {
    const parsed = Number(String(value ?? "").replace(/[^0-9.]/g, ""));
    return Number.isFinite(parsed) ? parsed : "";
  }
  return String(value ?? "");
}

function logDonorLookupClientDebug(stage, payload = {}) {
  if (process.env.NODE_ENV === "production") return;
  // Debug helper for lookup diagnostics in browser console.
  console.info("[donor-lookup-ui]", stage, payload);
}

const DONOR_TYPE_OPTIONS = [
  { label: "New Donor", value: "new" },
  { label: "Existing Donor", value: "existing" },
];

const DONOR_PROFILE_FIELD_KEYS = [
  "name",
  "pan",
  "email",
  "mobile",
  "address",
  "city",
  "state",
  "country",
  "pincode",
];

const REQUIRED_LOOKUP_AUTOFILL_FIELDS = [
  "name",
  "pan",
  "email",
  "mobile",
  "address",
  "city",
  "state",
  "country",
  "pincode",
];

const FORM_GRID_COL_PROPS = { xs: 24, sm: 12, lg: 8 };
const FORM_GRID_FULL_COL_PROPS = { xs: 24 };
const FORM_TEXTAREA_COL_PROPS = { xs: 24, sm: 24, md: 24, lg: 12 };

function getInitialLookupState() {
  return {
    loading: false,
    found: false,
    verified: false,
    verificationToken: "",
    verificationProof: "",
    hasPan: false,
    masked: null,
    // Which lookup this is, so a late answer for an earlier one is ignored.
    lookupSeq: 0,
    // The donor's last donation: only sent once the emailed code is checked.
    lastDonation: null,
    // Verified before but the proof ran out: verifying again keeps the
    // details the donor has edited and the schemes they've picked.
    reverify: false,
  };
}

const RAZORPAY_CHECKOUT_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";
let razorpayScriptPromise = null;

/**
 * Load Razorpay's checkout script once per page and resolve with the global
 * constructor it installs.
 */
function loadRazorpayCheckout() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Razorpay checkout is browser only"));
  }
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(
      `script[src="${RAZORPAY_CHECKOUT_SCRIPT}"]`,
    );
    const script = existing || document.createElement("script");
    const onLoad = () =>
      window.Razorpay
        ? resolve(window.Razorpay)
        : reject(new Error("Razorpay checkout failed to initialise"));
    script.addEventListener("load", onLoad);
    script.addEventListener("error", () => {
      razorpayScriptPromise = null;
      reject(new Error("Razorpay checkout script failed to load"));
    });
    if (!existing) {
      script.src = RAZORPAY_CHECKOUT_SCRIPT;
      script.async = true;
      document.body.appendChild(script);
    } else if (window.Razorpay) {
      onLoad();
    }
  });
  return razorpayScriptPromise;
}

// challengeId is set once a code has been emailed; until then the donor is on
// the email and mobile step.
function getInitialVerificationState() {
  return {
    email: "",
    mobile: "",
    code: "",
    challengeId: "",
    codeMessage: "",
  };
}

const VERIFICATION_CODE_LENGTH = 6;

export default function DonateNow(props = {}) {
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [encData, setEncData] = useState(null);
  const gatewayFormRef = useRef(null);
  const paymentResultHandledRef = useRef(false);
  // Verified payment: the order ID for the success panel and receipt download.
  const [paidOrderId, setPaidOrderId] = useState(null);
  const lookupTimerRef = useRef(null);
  const lastLookedUpRef = useRef("");
  const previousPurposeIdRef = useRef("");

  // OWN-02: show the price the payment route charges, never a saved override.
  const normalizedConfig = useMemo(() => {
    const config = normalizeDonateNowConfig(props);
    const purposes = applyTrustedSchemePrices(config.purposes);
    return { ...config, purposes };
  }, [props]);
  const {
    fieldConfig,
    purposes,
    purposeSource,
    copy,
    lookupSettings,
    paymentSettings,
    historyLink,
    donationTypeSelector,
  } = normalizedConfig;
  const typeSelectorOn = donationTypeSelector.enabled;

  useEffect(() => {
    if (!encData) return;

    const failGateway = () => {
      notification.error({
        message: "Payment gateway error",
        description: "Unable to open the payment gateway. Please try again.",
        placement: "bottomRight",
      });
      setEncData(null);
      setSubmitting(false);
    };

    // Razorpay opens its own checkout overlay and, with redirect enabled,
    // posts the result to our callback route just like CCAvenue does.
    if (encData.provider === "razorpay") {
      let cancelled = false;
      loadRazorpayCheckout()
        .then((Razorpay) => {
          if (cancelled) return;
          const checkout = new Razorpay({
            key: encData.keyId,
            amount: encData.amount,
            currency: encData.currency,
            order_id: encData.razorpayOrderId,
            name: encData.name,
            description: encData.description,
            prefill: encData.prefill || {},
            notes: encData.notes || {},
            callback_url: encData.callbackUrl,
            redirect: true,
            modal: {
              ondismiss: () => {
                notification.info({
                  message: "Payment cancelled",
                  description: "You closed the payment window before completing the donation.",
                  placement: "bottomRight",
                });
                setEncData(null);
                setSubmitting(false);
              },
            },
          });
          checkout.open();
        })
        .catch(() => {
          if (!cancelled) failGateway();
        });
      return () => {
        cancelled = true;
      };
    }

    const gatewayForm = gatewayFormRef.current;
    if (!gatewayForm) {
      failGateway();
      return;
    }
    gatewayForm.submit();
  }, [encData]);

  useEffect(() => {
    if (paymentResultHandledRef.current || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const paymentResult = params.get("donation");
    if (!paymentResult) return;
    paymentResultHandledRef.current = true;

    const orderId = params.get("order") || "";
    if (paymentResult === "success") {
      // A lasting panel with the receipt download, not a toast that disappears.
      setPaidOrderId(orderId);
    } else {
      const status = params.get("status");
      notification.error({
        message: status === "cancelled" ? "Payment cancelled" : "Payment unsuccessful",
        description: orderId
          ? `No successful payment was recorded for order ${orderId}.`
          : "The payment could not be completed or verified. Please try again.",
        placement: "bottomRight",
        duration: 8,
      });
    }

    ["donation", "order", "status", "reason"].forEach((key) => params.delete(key));
    const cleanQuery = params.toString();
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ""}${window.location.hash}`,
    );
  }, []);
  const selectablePurposes = useMemo(
    () =>
      purposes.filter((purpose) => {
        if (!purpose?.active) return false;
        const id = String(purpose.id || "").trim();
        const name = String(purpose.name || "").trim();
        return Boolean(id) && Boolean(name);
      }),
    [purposes],
  );
  const renderedPurposes = useMemo(() => {
    const cardEligiblePurposes = selectablePurposes.filter((purpose) => {
      if (purpose?.showOnCard === false) return false;
      const title = String(purpose.cardTitle || purpose.name || "").trim();
      const amountText = String(purpose.cardAmountText || "").trim();
      const amountValue = Number(
        purpose.fixedAmount || purpose.defaultAmount || 0,
      );
      return Boolean(title) && (Boolean(amountText) || amountValue > 0);
    });
    const byDisplayOrder = (a, b) => {
      const orderA = Number(a.displayOrder) || 0;
      const orderB = Number(b.displayOrder) || 0;
      if (orderA !== orderB) return orderA - orderB;
      return String(a.name || "").localeCompare(String(b.name || ""));
    };
    if (purposeSource === "custom") {
      return [...cardEligiblePurposes].sort(byDisplayOrder);
    }
    const fallbackById =
      purposeSource === "custom"
        ? new Map()
        : new Map(
            getDefaultDonateNowPurposes().map((purpose) => [
              String(purpose.id),
              purpose,
            ]),
          );
    const byId = new Map(
      cardEligiblePurposes.map((purpose) => [String(purpose.id), purpose]),
    );
    const figmaOrdered = DONATE_NOW_FIGMA_PURPOSE_ORDER.map(
      (id) => byId.get(id) || fallbackById.get(id),
    ).filter(Boolean);
    const figmaIds = new Set(figmaOrdered.map((purpose) => purpose.id));
    const remaining = cardEligiblePurposes
      .filter((purpose) => !figmaIds.has(purpose.id))
      .sort(byDisplayOrder);
    return [...figmaOrdered, ...remaining];
  }, [selectablePurposes, purposeSource]);

  // With the donation type buttons on, the type starts at the admin's default.
  const initialCategory = typeSelectorOn ? donationTypeSelector.defaultValue : "";
  const getStartingFieldValues = () => {
    const values = getInitialFieldValues(fieldConfig);
    if (initialCategory) values.donationCategory = initialCategory;
    return values;
  };
  // The page opens with nothing selected and a total of ₹0, so nobody donates
  // to a scheme they didn't pick.
  const [selectedSchemes, setSelectedSchemes] = useState({});
  // A returning donor's previous schemes, offered instead of applied because
  // the donor had already changed the selection: { cart, label }.
  const [repeatOffer, setRepeatOffer] = useState(null);
  // The amount typed for Other Amount, per donation type ("" with the type
  // buttons off).
  const [otherAmounts, setOtherAmounts] = useState({});
  const [donorType, setDonorType] = useState("");
  const [fieldValues, setFieldValues] = useState(getStartingFieldValues);
  const [additionalFieldValues, setAdditionalFieldValues] = useState({});
  const [lookupState, setLookupState] = useState(() => getInitialLookupState());
  const [verificationValues, setVerificationValues] = useState(() =>
    getInitialVerificationState(),
  );
  const [verifyingDonor, setVerifyingDonor] = useState(false);
  const [codeResendIn, setCodeResendIn] = useState(0);
  const codeInputRef = useRef(null);
  // Which lookup a verification answer belongs to: the donor may look up
  // someone else while a request is on its way.
  const lookupIdRef = useRef(0);
  const lookupSeqRef = useRef(0);
  // Field ids, so each label points at its field and an error is tied to the
  // field it's about (aria-invalid + aria-describedby) for screen readers.
  const fieldIdPrefix = `donate-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const fieldDomId = (key) => `${fieldIdPrefix}-${String(key).replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  const fieldA11y = (key, error) => ({
    id: fieldDomId(key),
    "data-check": key,
    "aria-invalid": error ? "true" : undefined,
    "aria-describedby": error ? `${fieldDomId(key)}-error` : undefined,
  });
  const fieldErrorId = (key) => `${fieldDomId(key)}-error`;
  lookupIdRef.current = lookupState.found ? lookupState.lookupSeq : 0;

  useEffect(() => {
    if (codeResendIn <= 0) return undefined;
    const timer = window.setTimeout(() => setCodeResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [codeResendIn]);

  useEffect(() => {
    if (verificationValues.challengeId) codeInputRef.current?.focus();
  }, [verificationValues.challengeId]);

  const isExistingDonor = donorType === "existing";
  const isNewDonor = donorType === "new";
  const isDonorTypeSelected = isExistingDonor || isNewDonor;
  const canUseDonationFields =
    isDonorTypeSelected && (!isExistingDonor || lookupState.found);
  const canEditProfileFields =
    isDonorTypeSelected &&
    (!isExistingDonor || (lookupState.found && lookupState.verified));
  const lookupAutofillFields = useMemo(
    () =>
      [...new Set([...lookupSettings.reusableFields, ...REQUIRED_LOOKUP_AUTOFILL_FIELDS])],
    [lookupSettings.reusableFields],
  );

  useEffect(() => {
    setSelectedSchemes({});
    setRepeatOffer(null);
    setOtherAmounts({});
    setDonorType("");
    setFieldValues(getStartingFieldValues());
    setAdditionalFieldValues({});
    setLookupState(getInitialLookupState());
    setVerificationValues(getInitialVerificationState());
    setVerifyingDonor(false);
    setErrors({});
    lastLookedUpRef.current = "";
    previousPurposeIdRef.current = "";
    // getStarting* only read the values listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectablePurposes, fieldConfig, initialCategory]);

  useEffect(() => {
    if (lookupTimerRef.current) {
      window.clearTimeout(lookupTimerRef.current);
      lookupTimerRef.current = null;
    }
    lastLookedUpRef.current = "";
    setLookupState(getInitialLookupState());
    setVerificationValues(getInitialVerificationState());
    setVerifyingDonor(false);
    setRepeatOffer(null);
    setFieldValues((previous) => {
      const defaults = getInitialFieldValues(fieldConfig);
      const next = { ...previous };
      next.lookup = defaults.lookup ?? "";
      DONOR_PROFILE_FIELD_KEYS.forEach((fieldKey) => {
        next[fieldKey] = defaults[fieldKey] ?? "";
      });
      return next;
    });
  }, [donorType, fieldConfig]);

  const selectedSchemeEntries = useMemo(() => {
    return Object.entries(selectedSchemes)
      .filter(([, qty]) => Number(qty) > 0)
      .map(([key, rawQty]) => {
        const { category, schemeId: id } = parseCartKey(key);
        const purpose = selectablePurposes.find(
          (p) => p.id === id || PURPOSE_ID_ALIASES[id] === p.id,
        );
        const isOther = purpose?.id === DONATE_NOW_OTHER_PURPOSE_ID;
        const qty = isOther ? 1 : Math.max(1, Number(rawQty) || 1);
        const typedAmount = Number(otherAmounts[category]);
        const unitAmount = isOther
          ? Number.isFinite(typedAmount) && typedAmount > 0
            ? typedAmount
            : 0
          : Number(purpose?.fixedAmount || purpose?.defaultAmount || purpose?.amount || 0);
        return {
          key,
          category,
          isOther,
          id: purpose?.id || id,
          schemeId: purpose?.id || id,
          name: purpose?.name || purpose?.cardTitle || id,
          schemeName: purpose?.name || purpose?.cardTitle || id,
          amount: unitAmount,
          quantity: qty,
          subtotal: unitAmount * qty,
          purpose,
        };
      })
      .filter((entry) => Boolean(entry.purpose))
      .sort((a, b) => {
        const order = donationTypeSelector.options;
        return order.indexOf(a.category) - order.indexOf(b.category);
      });
  }, [selectedSchemes, selectablePurposes, otherAmounts, donationTypeSelector.options]);

  const selectedCount = selectedSchemeEntries.length;
  const isMultipleSchemes = selectedCount > 1;
  const isSingleScheme = selectedCount === 1;
  const isNoScheme = selectedCount === 0;

  const singleSchemeEntry = isSingleScheme ? selectedSchemeEntries[0] : null;
  const selectedPurpose = singleSchemeEntry ? singleSchemeEntry.purpose : null;

  const nonZakatRestrictedScheme = useMemo(() => {
    return selectedSchemeEntries.find((entry) => {
      const p = selectablePurposes.find((item) => item.id === entry.schemeId);
      return isSchemeNonZakatOnly(p || entry.purpose || entry);
    });
  }, [selectedSchemeEntries, selectablePurposes]);

  // Only with the type buttons off: every scheme is shown together, so a
  // Non-Zakat-only one makes the donation Non-Zakat. With the buttons on, the
  // chosen type decides what is shown and is never changed here (Other shows
  // Non-Zakat-only schemes too).
  const isNonZakatOnlyEnforced = !typeSelectorOn && Boolean(nonZakatRestrictedScheme);

  const totalCalculatedAmount = useMemo(() => {
    return selectedSchemeEntries.reduce((sum, entry) => sum + entry.subtotal, 0);
  }, [selectedSchemeEntries]);

  const totalCalculatedQuantity = useMemo(() => {
    // An Other Amount is money, not a number of anything.
    return selectedSchemeEntries.reduce((sum, entry) => sum + (entry.isOther ? 0 : entry.quantity), 0);
  }, [selectedSchemeEntries]);

  const [mobileCartDrawerOpen, setMobileCartDrawerOpen] = useState(false);
  const cartDrawerRef = useRef(null);
  useDialogFocus(mobileCartDrawerOpen, cartDrawerRef);
  const [detailsInView, setDetailsInView] = useState(false);
  const donateRootRef = useRef(null);
  const detailsPanelRef = useRef(null);

  // Drives the mobile bar's single action: "Enter Details" until the form is
  // on screen, then the real submit. The bottom margin stops a sliver of the
  // form peeking above the bar from counting as "on screen".
  useEffect(() => {
    const panel = detailsPanelRef.current;
    if (!panel) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setDetailsInView(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setDetailsInView(entry.isIntersecting),
      { rootMargin: "0px 0px -40% 0px" },
    );
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (isNonZakatOnlyEnforced) {
      setFieldValues((prev) => {
        if (prev.donationCategory !== "Non-Zakat") {
          return { ...prev, donationCategory: "Non-Zakat" };
        }
        return prev;
      });
      setErrors((prev) => {
        if (prev.donationCategory) {
          const next = { ...prev };
          delete next.donationCategory;
          return next;
        }
        return prev;
      });
    }
  }, [isNonZakatOnlyEnforced]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.body.classList.add("donate-now-page-active");
    }
    return () => {
      if (typeof document !== "undefined") {
        document.body.classList.remove("donate-now-page-active");
        document.body.classList.remove("has-mobile-cart-active");
        document.body.classList.remove("has-mobile-cart-drawer-open");
      }
    };
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (selectedCount > 0) {
      document.body.classList.add("has-mobile-cart-active");
    } else {
      document.body.classList.remove("has-mobile-cart-active");
      setMobileCartDrawerOpen(false);
    }
  }, [selectedCount]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (mobileCartDrawerOpen) {
      document.body.classList.add("has-mobile-cart-drawer-open");
    } else {
      document.body.classList.remove("has-mobile-cart-drawer-open");
    }
  }, [mobileCartDrawerOpen]);

  const donationCategory = fieldValues.donationCategory || "";
  // Donor lookup and verification wait on the server; the donor may change
  // the type meanwhile, so they read the type when the answer arrives.
  const donationCategoryRef = useRef(donationCategory);
  donationCategoryRef.current = donationCategory;
  const selectedSchemesRef = useRef(selectedSchemes);
  selectedSchemesRef.current = selectedSchemes;

  // "Education Adoption Scheme ×2, Ration Support (Non-Zakat)".
  const describeCart = (cart) => {
    const keys = Object.keys(cart);
    const types = new Set(keys.map((key) => parseCartKey(key).category));
    return keys
      .map((key) => {
        const { category, schemeId } = parseCartKey(key);
        const purpose = selectablePurposes.find((item) => item.id === schemeId);
        const name =
          schemeId === DONATE_NOW_OTHER_PURPOSE_ID ? OTHER_AMOUNT_LABEL : purpose?.name || schemeId;
        const qty = Number(cart[key]) > 1 ? ` ×${cart[key]}` : "";
        const type = types.size > 1 && category ? ` (${category})` : "";
        return `${name}${qty}${type}`;
      })
      .join(", ");
  };

  const applyCart = (cart) => {
    setSelectedSchemes(cart);
    setRepeatOffer(null);
    if (typeSelectorOn) {
      const types = Object.keys(cart).map((key) => parseCartKey(key).category);
      if (!types.includes(donationCategoryRef.current)) {
        setFieldValues((prev) => ({ ...prev, donationCategory: types[0] }));
      }
    }
  };

  // A verified returning donor's previous schemes, each under its previous
  // type where this page allows it. They fill the selection only while it's
  // empty; otherwise the donor is offered them. Returns the cart put in, or
  // null.
  const applyRestoredSchemes = (lastDonation) => {
    const { cart, leftOut } = restorePreviousSchemes(lastDonation, selectablePurposes, {
      typeSelectorOn,
      options: donationTypeSelector.options,
    });
    if (Object.keys(cart).length === 0) {
      notifySchemesLeftOut(leftOut);
      return null;
    }
    const current = selectedSchemesRef.current;
    if (sameCart(current, {})) {
      notifySchemesLeftOut(leftOut);
      applyCart(cart);
      return cart;
    }
    setRepeatOffer(sameCart(current, cart) ? null : { cart, label: describeCart(cart) });
    return null;
  };

  const notifySchemesLeftOut = (names) => {
    if (names.length === 0) return;
    notification.info({
      key: "donation-type-removed-schemes",
      message: "Some previous schemes weren't added",
      description: `${names.join(", ")} ${
        names.length === 1 ? "isn't" : "aren't"
      } offered on this page under the type you gave before.`,
      placement: "bottomRight",
    });
  };

  // With the type buttons on, new lines go under the type being viewed.
  const cartCategory = typeSelectorOn ? donationCategory : "";

  // Choosing a type only changes which schemes are shown: what is already in
  // the donation stays, under the type it was added with.
  const handleDonationTypeChange = (nextType) => {
    if (!nextType || nextType === donationCategory) return;
    setFieldValues((prev) => ({ ...prev, donationCategory: nextType }));
    setErrors((prev) => {
      if (!prev.donationCategory) return prev;
      const next = { ...prev };
      delete next.donationCategory;
      return next;
    });
  };

  const isPurposeOfferedForType = (purpose, type = donationCategory) =>
    !typeSelectorOn || isSchemeShownForType(purpose, type);

  // Messages about the schemes or the amount are out of date once either changes.
  const clearSelectionErrors = () =>
    setErrors((prev) => {
      if (!prev.purpose && !prev.amount && !prev.otherAmount) return prev;
      const next = { ...prev };
      delete next.purpose;
      delete next.amount;
      delete next.otherAmount;
      return next;
    });

  const handleToggleScheme = (schemeId) => {
    const key = cartKey(cartCategory, schemeId);
    clearSelectionErrors();
    setSelectedSchemes((prev) => {
      const next = { ...prev };
      if (next[key]) {
        delete next[key];
      } else {
        const purpose = selectablePurposes.find((item) => item.id === schemeId);
        next[key] = getStartingQuantity(purpose);
      }
      return next;
    });
  };

  const handleRemoveLine = (key) => {
    clearSelectionErrors();
    // Its button goes with it, so the keyboard moves to the next line, or to the scheme cards.
    window.setTimeout(() => {
      if (document.activeElement !== document.body) return;
      const next = [...document.querySelectorAll(".item-remove-btn")].find((e) => e.getClientRects().length);
      (next || cartDrawerRef.current || donateRootRef.current?.querySelector("[data-scheme-card] [aria-pressed]"))?.focus({ preventScroll: true });
    }, 60);
    setSelectedSchemes((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleUpdateQuantity = (key, delta, event) => {
    if (event) event.stopPropagation();
    clearSelectionErrors();
    setSelectedSchemes((prev) => {
      const purpose = selectablePurposes.find(
        (item) => item.id === parseCartKey(key).schemeId,
      );
      if (!canChangeQuantity(purpose)) return prev;
      const current = prev[key] || 1;
      const nextVal = current + delta;
      if (nextVal < 1 || nextVal > MAX_SCHEME_QUANTITY) return prev;
      return { ...prev, [key]: nextVal };
    });
  };

  const handleOtherAmount = (category, rawValue) => {
    const cleaned = String(rawValue ?? "").replace(/[^\d.]/g, "").slice(0, 12);
    setOtherAmounts((prev) => ({ ...prev, [category || ""]: cleaned }));
    clearSelectionErrors();
  };

  const purposeRuleState = useMemo(() => {
    if (isSingleScheme && selectedPurpose) {
      return getPurposeRuleState(selectedPurpose, fieldConfig);
    }
    if (isMultipleSchemes) {
      // The admin's field settings still apply. The amount is the sum of the
      // schemes' fixed prices, so it is never typed; the summary above the
      // Donate button lists the schemes, so Purpose and quantity are hidden.
      const { hidden, disabled, required } = getPurposeRuleState(null, fieldConfig);
      hidden.add("purpose");
      hidden.add("studentsCount");
      required.delete("purpose");
      required.delete("studentsCount");
      hidden.delete("amount");
      disabled.add("amount");
      required.add("amount");
      return { hidden, disabled, required };
    }
    // Nothing selected yet: the admin's field settings still apply, and the
    // amount waits for a scheme rather than taking a number that goes nowhere.
    const noScheme = getPurposeRuleState(null, fieldConfig);
    noScheme.disabled.add("amount");
    noScheme.required.delete("amount");
    return noScheme;
  }, [
    isSingleScheme,
    isMultipleSchemes,
    selectedPurpose,
    fieldConfig,
  ]);

  // Other Amount alone: the Amount field is where its amount is typed (it is
  // also typed on its card). Every scheme has a fixed price, and that price is
  // what the payment route charges, so the donor can't type over it.
  const isCustomSingleAmount = isSingleScheme && Boolean(singleSchemeEntry?.isOther);
  const isAmountFromSchemes = selectedCount > 0 && !isCustomSingleAmount;
  const payableAmount = totalCalculatedAmount;
  // Shown as soon as the total passes what one online payment can take, not
  // only when Donate is clicked. The payment route refuses it too.
  const amountLimitMessage =
    Number(payableAmount) > MAX_ONLINE_DONATION_AMOUNT
      ? `Online donations are limited to ${formatInr(MAX_ONLINE_DONATION_AMOUNT)}. Please lower the amount or contact MESCO for a larger donation.`
      : "";
  const otherLineMissingAmount = selectedSchemeEntries.find(
    (entry) => entry.isOther && !(entry.amount > 0),
  );

  const {
    hidden: hiddenFields,
    disabled: disabledFields,
    required: requiredFields,
  } = useMemo(
    () => applyPanAmountRule(purposeRuleState, payableAmount),
    [purposeRuleState, payableAmount],
  );
  const isPanMandatory = requiredFields.has("pan");

  // Lowering the amount below the threshold withdraws any PAN error it caused.
  useEffect(() => {
    if (isPanMandatory) return;
    setErrors((previous) => {
      const staleField = previous.pan === PAN_REQUIRED_MESSAGE;
      const staleVerify =
        previous.donorVerification === PAN_REQUIRED_VERIFY_MESSAGE;
      if (!staleField && !staleVerify) return previous;
      const next = { ...previous };
      if (staleField) delete next.pan;
      if (staleVerify) delete next.donorVerification;
      return next;
    });
  }, [isPanMandatory]);

  const additionalFields = useMemo(() => {
    if (isSingleScheme && selectedPurpose) {
      return Array.isArray(selectedPurpose.additionalFields)
        ? selectedPurpose.additionalFields.filter(
            (field) => field.active && !field.hidden,
          )
        : [];
    }
    if (isMultipleSchemes) {
      const seen = new Set();
      const merged = [];
      selectedSchemeEntries.forEach((entry) => {
        if (Array.isArray(entry.purpose?.additionalFields)) {
          entry.purpose.additionalFields.forEach((field) => {
            if (field.active && !field.hidden && !seen.has(field.key)) {
              seen.add(field.key);
              merged.push(field);
            }
          });
        }
      });
      return merged;
    }
    return [];
  }, [
    isSingleScheme,
    isMultipleSchemes,
    selectedPurpose,
    selectedSchemeEntries,
  ]);

  // The Purpose, quantity and Amount fields follow the selection.
  useEffect(() => {
    setFieldValues((previous) => {
      const next = { ...previous };
      next.purpose = isSingleScheme && selectedPurpose ? selectedPurpose.id : "";
      if (isSingleScheme && singleSchemeEntry) {
        next.studentsCount = String(singleSchemeEntry.quantity);
      }
      next.amount = isCustomSingleAmount
        ? String(otherAmounts[singleSchemeEntry.category] || "")
        : totalCalculatedAmount > 0
          ? String(totalCalculatedAmount)
          : "";
      const changed = ["purpose", "studentsCount", "amount"].some(
        (key) => String(next[key] ?? "") !== String(previous[key] ?? ""),
      );
      return changed ? next : previous;
    });
    previousPurposeIdRef.current = selectedPurpose?.id || "";
  }, [
    isSingleScheme,
    isCustomSingleAmount,
    selectedPurpose,
    singleSchemeEntry,
    otherAmounts,
    totalCalculatedAmount,
  ]);

  const mainTitle = String(props?.mainTitle || "").trim();
  const subTitle = String(props?.subTitle || "").trim();
  const titleEnabled = props?.donateNowTitleEnabled !== false;
  const subTitleEnabled = props?.donateNowSubTitleEnabled !== false;
  const titleColor = resolveColor(props?.titleColorKey, getColor("primary"));
  const subTitleColor = resolveColor(
    props?.donateNowSubTitleColorKey,
    undefined,
  );

  const donateButtonBg = props?.donateNowBtnBgColorKey ? getSmallButtonFill(props.donateNowBtnBgColorKey) : "#8b1a1a";
  const donateButtonText = resolveColor(
    props?.donateNowBtnTextColorKey,
    "#ffffff",
  );
  const qrBtnBorder = resolveColor(
    props?.donateNowQrBtnBorderColorKey,
    "#8b1a1a",
  );
  const qrBtnText = resolveColor(props?.donateNowQrBtnTextColorKey, "#8b1a1a");
  const formHeadingColor = resolveColor(
    props?.donateNowFormHeadingColorKey,
    "#111111",
  );
  const cardBg = resolveColor(props?.donateNowCardBgColorKey, "#ffffff");
  const cardBorder = resolveColor(
    props?.donateNowCardBorderColorKey,
    "rgba(224, 60, 51, 0.2)",
  );
  const cardTitleColor = resolveColor(
    props?.donateNowCardTitleColorKey,
    "rgba(38, 42, 44, 0.9)",
  );
  // Amounts are small bold text on white cards: use the text-safe red.
  const cardAmountColor = getTextColor(
    String(props?.donateNowCardAmountColorKey ?? "").trim() || "primary",
  );
  const cardDescColor = resolveColor(
    props?.donateNowCardDescriptionColorKey,
    "rgba(38, 42, 44, 0.9)",
  );
  const cardHoverBg = resolveColor(
    props?.donateNowCardHoverBgColorKey,
    "#fff6f5",
  );
  const cardHoverBorder = resolveColor(
    props?.donateNowCardHoverBorderColorKey,
    "rgba(224, 60, 51, 0.35)",
  );
  const cardHoverText = resolveColor(
    props?.donateNowCardHoverTextColorKey,
    "",
  );
  const cardHoverAmount = getTextColor(props?.donateNowCardHoverAmountColorKey) || "";
  const cardActiveBg = resolveColor(
    props?.donateNowCardActiveBgColorKey || props?.donateNowPkgActiveColorKey,
    "#fbebeb",
  );
  const cardActiveBorder = resolveColor(
    props?.donateNowCardActiveBorderColorKey,
    "",
  );
  const cardActiveText = resolveColor(
    props?.donateNowCardActiveTextColorKey,
    "",
  );
  const cardActiveAmount = resolveColor(
    props?.donateNowCardActiveAmountColorKey,
    "",
  );
  const pkgActiveColor = cardActiveBg;

  const qrImageDesktop = String(
    props?.donateNowQrImageDesktop || props?.donateNowQrImageUrl || "",
  ).trim();
  const qrImageMobile = String(props?.donateNowQrImageMobile || "").trim();
  const qrImageUrl = qrImageDesktop || qrImageMobile;

  const PREFIX = "donateNow";
  const sectionBgType = (
    props?.[`${PREFIX}SectionBgType`] ?? "default"
  ).toString();
  const sectionBgImage = String(
    props?.[`${PREFIX}SectionBgImage`] ?? "",
  ).trim();
  const sectionBgColorKey = String(
    props?.[`${PREFIX}SectionBgColorKey`] ?? "",
  ).trim();
  const sectionBgClassName =
    sectionBgType === "default" ? "defaultBackground" : undefined;
  const sectionBgStyleBase =
    sectionBgType === "image" && sectionBgImage
      ? {
          backgroundImage: `url(${sectionBgImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center center",
          backgroundRepeat: "no-repeat",
        }
      : sectionBgType === "color" && sectionBgColorKey
        ? {
            backgroundColor: getColor(sectionBgColorKey),
            backgroundImage: "none",
          }
        : undefined;
  const sectionBgStyle = {
    ...(sectionBgStyleBase || {}),
    ...(props?.[`${PREFIX}SectionPaddingTop`] != null
      ? { paddingTop: `${Number(props[`${PREFIX}SectionPaddingTop`])}px` }
      : {}),
    ...(props?.[`${PREFIX}SectionPaddingBottom`] != null
      ? { paddingBottom: `${Number(props[`${PREFIX}SectionPaddingBottom`])}px` }
      : {}),
    ...(props?.[`${PREFIX}SectionMarginTop`] != null
      ? { marginTop: `${Number(props[`${PREFIX}SectionMarginTop`])}px` }
      : {}),
    ...(props?.[`${PREFIX}SectionMarginBottom`] != null
      ? { marginBottom: `${Number(props[`${PREFIX}SectionMarginBottom`])}px` }
      : {}),
  };

  const pageContainerBgType = (
    props?.[`${PREFIX}PageContainerBgType`] ?? "default"
  ).toString();
  const pageContainerBgImage = String(
    props?.[`${PREFIX}PageContainerBgImage`] ?? "",
  ).trim();
  const pageContainerBgColorKey = String(
    props?.[`${PREFIX}PageContainerBgColorKey`] ?? "",
  ).trim();
  const pageContainerBgStyleBase =
    pageContainerBgType === "image" && pageContainerBgImage
      ? {
          backgroundImage: `url(${pageContainerBgImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }
      : pageContainerBgType === "color" && pageContainerBgColorKey
        ? {
            backgroundColor: getColor(pageContainerBgColorKey),
            backgroundImage: "none",
          }
        : undefined;
  const pageContainerBgStyle = {
    ...(pageContainerBgStyleBase || {}),
    ...(props?.[`${PREFIX}PageContainerPaddingTop`] != null
      ? { paddingTop: `${Number(props[`${PREFIX}PageContainerPaddingTop`])}px` }
      : {}),
    ...(props?.[`${PREFIX}PageContainerPaddingRight`] != null
      ? {
          paddingRight: `${Number(props[`${PREFIX}PageContainerPaddingRight`])}px`,
        }
      : {}),
    ...(props?.[`${PREFIX}PageContainerPaddingBottom`] != null
      ? {
          paddingBottom: `${Number(props[`${PREFIX}PageContainerPaddingBottom`])}px`,
        }
      : {}),
    ...(props?.[`${PREFIX}PageContainerPaddingLeft`] != null
      ? {
          paddingLeft: `${Number(props[`${PREFIX}PageContainerPaddingLeft`])}px`,
        }
      : {}),
    ...(props?.[`${PREFIX}PageContainerMarginTop`] != null
      ? { marginTop: `${Number(props[`${PREFIX}PageContainerMarginTop`])}px` }
      : {}),
    ...(props?.[`${PREFIX}PageContainerMarginBottom`] != null
      ? {
          marginBottom: `${Number(props[`${PREFIX}PageContainerMarginBottom`])}px`,
        }
      : {}),
  };

  const selectPurpose = (nextPurposeId) => {
    if (!nextPurposeId) {
      setSelectedSchemes({});
    } else {
      const purpose = selectablePurposes.find((item) => item.id === nextPurposeId);
      // Swapping the scheme changes nothing else: a Zakat donation stays Zakat,
      // whichever type is being viewed above, and the quantity stays.
      const previous = singleSchemeEntry;
      const keepQuantity =
        canChangeQuantity(purpose) && !previous?.isOther && canChangeQuantity(previous?.purpose);
      setSelectedSchemes({
        [cartKey(previous ? previous.category : cartCategory, nextPurposeId)]: keepQuantity
          ? previous.quantity
          : getStartingQuantity(purpose),
      });
    }
    if (errors.purpose) {
      setErrors((previous) => ({ ...previous, purpose: "" }));
    }
  };

  const isBaseFieldVisible = (fieldKey) => {
    if (fieldKey === "lookup") return isExistingDonor;
    if (fieldKey === "donationCategory" && typeSelectorOn) return false;
    if (!isDonorTypeSelected) return false;
    if (isExistingDonor && !lookupState.found) return false;
    return !hiddenFields.has(fieldKey);
  };

  const handleDonorTypeChange = (nextDonorType) => {
    lastLookedUpRef.current = "";
    setDonorType(nextDonorType || "");
    // The other donor type has its own fields, so mistakes in the old ones go. What's wrong with the
    // selection or the amount hasn't changed.
    setErrors(({ purpose, amount }) => ({ ...(purpose && { purpose }), ...(amount && { amount }) }));
  };

  const handleFieldValue = (fieldKey, nextValue) => {
    if (fieldKey === "donationCategory" && isNonZakatOnlyEnforced) {
      nextValue = "Non-Zakat";
    }
    if (fieldKey === "lookup") {
      lastLookedUpRef.current = "";
      setRepeatOffer(null);
      setLookupState(getInitialLookupState());
      setVerificationValues(getInitialVerificationState());
      setVerifyingDonor(false);
    }
    const activeQtyKey = selectedPurpose?.quantityFieldKey || "studentsCount";
    if (fieldKey === activeQtyKey || fieldKey === "studentsCount") {
      if (isSingleScheme && singleSchemeEntry) {
        const parsed = parseInt(nextValue, 10);
        if (
          !Number.isNaN(parsed) &&
          parsed >= 1 &&
          canChangeQuantity(singleSchemeEntry.purpose)
        ) {
          setSelectedSchemes({
            [singleSchemeEntry.key]: Math.min(MAX_SCHEME_QUANTITY, parsed),
          });
        }
      }
    }
    if (fieldKey === "amount" && isCustomSingleAmount) {
      handleOtherAmount(singleSchemeEntry.category, nextValue);
      return;
    }
    setFieldValues((previous) => ({ ...previous, [fieldKey]: nextValue }));
    if (errors[fieldKey]) {
      setErrors((previous) => ({ ...previous, [fieldKey]: "" }));
    }
  };


  const handleAdditionalValue = (fieldKey, nextValue) => {
    setAdditionalFieldValues((previous) => ({
      ...previous,
      [fieldKey]: nextValue,
    }));
    const errorKey = `additional:${fieldKey}`;
    if (errors[errorKey]) {
      setErrors((previous) => ({ ...previous, [errorKey]: "" }));
    }
  };

  const handleVerificationValue = (fieldKey, nextValue) => {
    setVerificationValues((previous) => ({ ...previous, [fieldKey]: nextValue }));
    const errorKeyMap = {
      email: "verifyEmail",
      mobile: "verifyMobile",
      code: "verifyCode",
    };
    const errorKey = errorKeyMap[fieldKey];
    setErrors((previous) => {
      const next = { ...previous };
      if (errorKey) delete next[errorKey];
      delete next.donorVerification;
      return next;
    });
  };

  const getLookupValidationError = (lookupValue, required = false) =>
    getFieldValidationError(
      "lookup",
      lookupValue,
      fieldConfig.lookup || DONATE_NOW_BASE_FIELDS[0],
      required,
    );

  const lookupAllowed = (lookupValue) => {
    if (!isExistingDonor || !lookupSettings.enabled) return false;

    const trimmed = normalizeText(lookupValue);
    if (!trimmed || trimmed.length < lookupSettings.minimumCharacters)
      return false;

    if (trimmed.includes("@")) {
      return lookupSettings.lookupByEmail && isValidEmail(trimmed);
    }

    return (
      lookupSettings.lookupByMobile &&
      toDigits(trimmed).length >= 10 &&
      toDigits(trimmed).length <= 15
    );
  };

  const performLookup = async (lookupValue, options = {}) => {
    const { showValidationError = false } = options;
    if (lookupTimerRef.current) {
      window.clearTimeout(lookupTimerRef.current);
      lookupTimerRef.current = null;
    }

    const trimmedLookup = normalizeText(lookupValue);
    if (!isExistingDonor || !lookupSettings.enabled) return;
    if (!trimmedLookup) {
      lastLookedUpRef.current = "";
      setLookupState(getInitialLookupState());
      if (showValidationError) {
        setErrors((previous) => ({
          ...previous,
          lookup:
            getLookupValidationError(trimmedLookup, true) ||
            "Email / Mobile No. is required",
        }));
      }
      return;
    }

    const lookupValidationError = getLookupValidationError(trimmedLookup);
    if (lookupValidationError) {
      lastLookedUpRef.current = "";
      setLookupState(getInitialLookupState());
      if (showValidationError) {
        setErrors((previous) => ({ ...previous, lookup: lookupValidationError }));
      }
      return;
    }
    if (!lookupAllowed(trimmedLookup)) return;

    if (
      lastLookedUpRef.current === trimmedLookup &&
      (lookupState.found || lookupState.loading)
    ) {
      return;
    }
    lastLookedUpRef.current = trimmedLookup;

    setLookupState((previous) => ({ ...previous, loading: true }));
    setErrors((previous) => {
      const next = { ...previous };
      delete next.lookup;
      delete next.donorVerification;
      delete next.verifyEmail;
      delete next.verifyMobile;
      delete next.verifyCode;
      return next;
    });
    try {
      const include = lookupAutofillFields.join(",");
      const url = `/api/payment/donor-lookup?q=${encodeURIComponent(
        trimmedLookup,
      )}&include=${encodeURIComponent(include)}`;
      const res = await fetch(url);
      let data = null;
      try {
        data = await res.json();
      } catch (parseError) {
        logDonorLookupClientDebug("response-parse-failed", {
          lookupValue: trimmedLookup,
          status: res.status,
          statusText: res.statusText,
          parseError: parseError?.message || "",
        });
      }

      logDonorLookupClientDebug("response", {
        lookupValue: trimmedLookup,
        ok: res.ok,
        status: res.status,
        payload: data,
      });

      if (!res.ok) {
        lastLookedUpRef.current = "";
        setLookupState(getInitialLookupState());
        setErrors((previous) => ({
          ...previous,
          lookup: "Lookup request failed. Please try again.",
        }));
        setFieldValues((previous) => {
          const defaults = getInitialFieldValues(fieldConfig);
          const next = { ...previous };
          DONOR_PROFILE_FIELD_KEYS.forEach((fieldKey) => {
            next[fieldKey] = defaults[fieldKey] ?? "";
          });
          return next;
        });
        return;
      }
      if (!data?.found || !data?.donorMasked) {
        lastLookedUpRef.current = "";
        setLookupState(getInitialLookupState());
        setVerificationValues(getInitialVerificationState());
        setErrors((previous) => ({
          ...previous,
          lookup:
            copy.donorNotFoundMessage ||
            "No donor found for this email / mobile.",
        }));
        setFieldValues((previous) => {
          const defaults = getInitialFieldValues(fieldConfig);
          const next = { ...previous };
          DONOR_PROFILE_FIELD_KEYS.forEach((fieldKey) => {
            next[fieldKey] = defaults[fieldKey] ?? "";
          });
          return next;
        });
        return;
      }

      setLookupState({
        loading: false,
        found: true,
        verified: false,
        verificationToken: String(data.verificationToken || ""),
        verificationProof: "",
        hasPan: Boolean(data.hasPan),
        masked: data.masked || null,
        lookupSeq: (lookupSeqRef.current += 1),
        lastDonation: null,
      });

      setFieldValues((previous) => {
        const next = { ...previous };
        lookupAutofillFields.forEach((fieldKey) => {
          if (!DONATE_NOW_BASE_FIELDS.some((field) => field.key === fieldKey))
            return;
          const incoming = String(data?.donorMasked?.[fieldKey] ?? "").trim();
          if (incoming) next[fieldKey] = incoming;
        });
        return next;
      });
      setVerificationValues(getInitialVerificationState());

      if (copy.donorFoundMessage) {
        notification.success({
          key: "returning-donor-lookup-notice",
          message: "Returning donor found",
          description:
            "Donor identified. You can donate now, or verify with an emailed code to see and update your details.",
          placement: "bottomRight",
        });
      }
    } catch (error) {
      lastLookedUpRef.current = "";
      logDonorLookupClientDebug("request-failed", {
        lookupValue: trimmedLookup,
        message: error?.message || "",
      });
      setLookupState(getInitialLookupState());
      setErrors((previous) => ({
        ...previous,
        lookup: "Lookup request failed. Please try again.",
      }));
      setFieldValues((previous) => {
        const defaults = getInitialFieldValues(fieldConfig);
        const next = { ...previous };
        DONOR_PROFILE_FIELD_KEYS.forEach((fieldKey) => {
          next[fieldKey] = defaults[fieldKey] ?? "";
        });
        return next;
      });
    }
  };

  const verificationRequest = async (extra) => {
    const response = await fetch("/api/payment/donor-lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: lookupState.verificationToken,
        email: normalizeText(verificationValues.email).toLowerCase(),
        mobile: normalizeText(verificationValues.mobile),
        ...extra,
      }),
    });
    const data = await response.json();
    logDonorLookupClientDebug("verify-response", {
      ok: response.ok,
      status: response.status,
      payload: data,
    });
    return { response, data };
  };

  const setVerificationError = (message) =>
    setErrors((previous) => ({ ...previous, donorVerification: message }));

  const getVerificationErrors = () => {
    const nextErrors = {};
    if (!isValidEmail(normalizeText(verificationValues.email).toLowerCase())) {
      nextErrors.verifyEmail = "Please enter a valid email";
    }
    if (!isValidPhone(normalizeText(verificationValues.mobile), 10, 10)) {
      nextErrors.verifyMobile = "Please enter a valid 10-digit mobile number";
    }
    if (normalizeText(verificationValues.code).length !== VERIFICATION_CODE_LENGTH) {
      nextErrors.verifyCode = `Enter the ${VERIFICATION_CODE_LENGTH}-digit code from the email`;
    }
    return nextErrors;
  };

  // Step 1: the email and mobile must match the donor's record before a code
  // is emailed. Also used by "Resend code".
  const sendVerificationCode = async () => {
    if (!lookupState.found || lookupState.verified || verifyingDonor) return;

    const { verifyCode: _code, ...nextErrors } = getVerificationErrors();
    if (Object.keys(nextErrors).length > 0) {
      setErrors((previous) => ({ ...previous, ...nextErrors }));
      return;
    }
    if (!lookupState.verificationToken) {
      setVerificationError("Verification expired. Please lookup again.");
      return;
    }

    const lookupId = lookupState.lookupSeq;
    setVerifyingDonor(true);
    setErrors((previous) => {
      const next = { ...previous };
      delete next.donorVerification;
      delete next.verifyCode;
      return next;
    });
    try {
      const { response, data } = await verificationRequest();
      if (lookupIdRef.current !== lookupId) return;
      if (!response.ok || !data?.codeSent || !data?.challengeId) {
        setVerificationError(data?.error || "We couldn't send a code. Please try again.");
        return;
      }
      if (data.verificationToken) {
        setLookupState((previous) => ({
          ...previous,
          verificationToken: String(data.verificationToken),
        }));
      }
      setVerificationValues((previous) => ({
        ...previous,
        code: "",
        challengeId: String(data.challengeId),
        codeMessage: String(data.message || ""),
      }));
      setCodeResendIn(Number(data.resendAfterSeconds) || 60);
    } catch (error) {
      logDonorLookupClientDebug("send-code-failed", { message: error?.message || "" });
      if (lookupIdRef.current === lookupId) {
        setVerificationError("We couldn't send a code. Please try again.");
      }
    } finally {
      setVerifyingDonor(false);
    }
  };

  const changeVerificationContact = () => {
    setVerificationValues((previous) => ({
      ...getInitialVerificationState(),
      email: previous.email,
      mobile: previous.mobile,
    }));
    setErrors((previous) => {
      const next = { ...previous };
      delete next.donorVerification;
      delete next.verifyCode;
      return next;
    });
  };

  // Step 2: only a correct code brings back the donor's full details.
  const verifyExistingDonor = async () => {
    if (!lookupState.found || lookupState.verified || verifyingDonor) return;
    if (verificationValues.code.length !== VERIFICATION_CODE_LENGTH) {
      setErrors((previous) => ({
        ...previous,
        verifyCode: `Enter the ${VERIFICATION_CODE_LENGTH}-digit code from the email`,
      }));
      return;
    }

    const lookupId = lookupState.lookupSeq;
    setVerifyingDonor(true);
    try {
      const { response, data } = await verificationRequest({
        challengeId: verificationValues.challengeId,
        code: verificationValues.code,
        include: lookupAutofillFields.join(","),
      });
      if (lookupIdRef.current !== lookupId) return;

      if (!response.ok || !data?.verified || !data?.donor) {
        setVerificationError(
          data?.error || "Verification failed. Please check your details and try again.",
        );
        return;
      }

      const reverifying = lookupState.reverify;
      setLookupState((previous) => ({
        ...previous,
        loading: false,
        found: true,
        verified: true,
        reverify: false,
        verificationProof: String(data?.verificationProof || ""),
        lastDonation: data?.lastDonation || null,
      }));

      if (!reverifying) setFieldValues((previous) => {
        const next = { ...previous };
        lookupAutofillFields.forEach((fieldKey) => {
          if (!DONATE_NOW_BASE_FIELDS.some((field) => field.key === fieldKey))
            return;
          const incoming = String(data?.donor?.[fieldKey] ?? "").trim();
          if (incoming) next[fieldKey] = incoming;
        });
        return next;
      });

      // The previous schemes fill an untouched selection; a selection the
      // donor has made is kept and the previous schemes are offered instead.
      if (data?.lastDonation && !reverifying) {
        applyRestoredSchemes(data.lastDonation);
      }

      setErrors((previous) => {
        const next = { ...previous };
        delete next.donorVerification;
        delete next.verifyEmail;
        delete next.verifyMobile;
        delete next.verifyCode;
        return next;
      });
      notification.success({
        message: "Verification complete",
        description: "Full donor details unlocked. You can review and update.",
        placement: "bottomRight",
      });
    } catch (error) {
      logDonorLookupClientDebug("verify-request-failed", {
        message: error?.message || "",
      });
      setErrors((previous) => ({
        ...previous,
        donorVerification: "Verification failed. Please try again.",
      }));
    } finally {
      setVerifyingDonor(false);
    }
  };

  const scheduleLookup = (nextLookupValue) => {
    if (!isExistingDonor || !lookupSettings.enabled) return;
    if (lookupTimerRef.current) {
      window.clearTimeout(lookupTimerRef.current);
    }

    const trimmedLookup = normalizeText(nextLookupValue);
    if (!trimmedLookup || getLookupValidationError(trimmedLookup)) {
      setLookupState(getInitialLookupState());
      return;
    }
    if (!lookupAllowed(trimmedLookup)) return;

    lookupTimerRef.current = window.setTimeout(() => {
      performLookup(trimmedLookup);
    }, 600);
  };

  useEffect(() => {
    return () => {
      if (lookupTimerRef.current) window.clearTimeout(lookupTimerRef.current);
    };
  }, []);

  // Read out once the donor stops: how much it comes to now.
  const [spokenTotal, setSpokenTotal] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const total = selectedCount ? `Your donation: ${formatInr(payableAmount) || "₹0"}` : "Nothing selected";
      setSpokenTotal((previous) => (selectedCount || previous ? total : ""));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [payableAmount, selectedCount]);

  // The header's Donate Now (or a menu link) on this page would load it again and empty the donation.
  // Once something is chosen it goes to the form instead.
  useEffect(() => {
    if (!selectedCount) return undefined;
    const stay = (event) => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.("a[href]");
      if (!link || link.target === "_blank" || link.hash || link.search) return;
      if (link.origin !== window.location.origin || link.pathname !== window.location.pathname) return;
      event.preventDefault();
      donateRootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    document.addEventListener("click", stay, true);
    return () => document.removeEventListener("click", stay, true);
  }, [selectedCount]);

  const getFormErrors = () => {
    const nextErrors = {};

    if (!isDonorTypeSelected) {
      nextErrors.donorType = "Please select donor type";
    }

    if (isExistingDonor) {
      const lookupValue = normalizeText(fieldValues.lookup);
      const lookupError = getLookupValidationError(lookupValue, true);
      if (lookupError) {
        nextErrors.lookup = lookupError;
      } else if (!lookupState.found) {
        nextErrors.lookup =
          copy.donorNotFoundMessage ||
          "Please identify the existing donor using email / mobile.";
      }
    }

    if (isExistingDonor && !lookupState.found) return nextErrors;

    DONATE_NOW_BASE_FIELDS.forEach((baseField) => {
      const key = baseField.key;
      const config = fieldConfig[key] || baseField;

      if (!isBaseFieldVisible(key)) return;
      if (key === "purpose") return;
      if (key === "lookup") return;

      // When existing donor is unverified, profile fields are masked and loaded securely from DB on backend
      if (
        isExistingDonor &&
        !lookupState.verified &&
        DONOR_PROFILE_FIELD_KEYS.includes(key)
      ) {
        return;
      }

      const required = requiredFields.has(key);
      const validationError = getFieldValidationError(
        key,
        fieldValues[key],
        config,
        required,
        selectedPurpose,
      );
      if (validationError) nextErrors[key] = validationError;
    });

    // Masked fields are skipped above, so a returning donor with no PAN on
    // file has to verify before they can add one.
    if (
      isPanMandatory &&
      isExistingDonor &&
      !lookupState.verified &&
      !lookupState.hasPan
    ) {
      nextErrors.donorVerification = PAN_REQUIRED_VERIFY_MESSAGE;
    }

    if (selectedCount === 0) {
      nextErrors.purpose = "Please select at least one donation scheme";
    } else if (otherLineMissingAmount) {
      const message = typeSelectorOn
        ? `Please enter the amount for Other Amount (${otherLineMissingAmount.category}).`
        : "Please enter the amount for Other Amount.";
      // Beside the box it's about: the Amount field, or the box on the card when
      // that card is showing.
      if (isCustomSingleAmount) nextErrors.amount = message;
      else if (otherLineMissingAmount.category === cartCategory) nextErrors.otherAmount = message;
      else nextErrors.purpose = message;
    }

    // The payment route refuses more than this in one online payment. Same
    // words as the note shown while typing, which hides once this shows.
    if (amountLimitMessage) {
      if (isAmountFromSchemes) nextErrors.purpose = amountLimitMessage;
      else nextErrors.amount = amountLimitMessage;
    }

    if (canUseDonationFields) {
      additionalFields.forEach((extraField) => {
        const currentValue = additionalFieldValues[extraField.key];
        const normalized = normalizeText(currentValue);
        const errorKey = `additional:${extraField.key}`;

        if (extraField.required && !normalized) {
          nextErrors[errorKey] = `${extraField.label} is required`;
          return;
        }
        if (
          extraField.type === "number" &&
          normalized &&
          Number.isNaN(Number(normalized))
        ) {
          nextErrors[errorKey] = `${extraField.label} must be a number`;
        }
      });
    }

    return nextErrors;
  };

  const validateBeforeSubmit = () => {
    const nextErrors = getFormErrors();
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  // Checks a field when the donor leaves it, with the same rules the buttons
  // use. Purpose waits for the Donate button (schemes are picked on the cards),
  // and the lookup field runs its own check when it's left.
  const checkOnLeave = useCheckOnLeave((key) => {
    if (key === "purpose" || key === "lookup") return undefined;
    if (key === "verifyEmail" || key === "verifyMobile" || key === "verifyCode") {
      // Verifying is optional, so only a mistyped value is worth a message.
      const typed = { verifyEmail: "email", verifyMobile: "mobile", verifyCode: "code" }[key];
      return normalizeText(verificationValues[typed]) ? getVerificationErrors()[key] || "" : undefined;
    }
    return getFormErrors()[key] || "";
  }, showIn(setErrors));

  // The part of a scheme card that acts as the button. The quantity and amount
  // sit beside it, not inside: a key pressed on "+" used to remove the scheme.
  // A click anywhere on the card still counts, through the card itself.
  const cardChoiceProps = (purposeId, isSelected) => ({
    role: "button",
    tabIndex: 0,
    "aria-pressed": isSelected,
    onKeyDown: (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      handleToggleScheme(purposeId);
    },
  });

  const showDonorDetails = () => {
    const panel = detailsPanelRef.current;
    if (!panel) return;
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
    panel.focus({ preventScroll: true });
  };

  // Errors can sit far above the button that was pressed, so bring the first
  // one into view and put the cursor in its field (or on the first scheme, when
  // none is chosen). Runs on the next frame, once setErrors has rendered it.
  const revealFirstError = () => {
    window.requestAnimationFrame(() => {
      const root = donateRootRef.current;
      const firstError = root?.querySelector("[data-donate-error]");
      if (firstError) {
        firstError.scrollIntoView({ behavior: "smooth", block: "center" });
        const field =
          (firstError.id && root.querySelector(`[aria-describedby~="${firstError.id}"]`)) ||
          root.querySelector("[data-scheme-card] [aria-pressed]");
        field?.focus({ preventScroll: true });
      } else {
        showDonorDetails();
      }
    });
  };

  const handleSubmit = async () => {
    if (submitting) return;
    if (!validateBeforeSubmit()) {
      revealFirstError();
      return;
    }

    const donor = {
      name: normalizeText(fieldValues.name),
      email: normalizeText(fieldValues.email),
      // Re-sanitize on submit as well: autofill and donor-lookup populate
      // these fields without going through the input's onChange filter.
      mobile:
        toDigits(sanitizeFieldInput("mobile", fieldValues.mobile)) ||
        normalizeText(fieldValues.mobile),
      pan: sanitizeFieldInput("pan", fieldValues.pan),
      address: normalizeText(fieldValues.address),
      city: normalizeText(fieldValues.city),
      state: normalizeText(fieldValues.state),
      country: normalizeText(fieldValues.country || "India"),
      pincode: sanitizeFieldInput("pincode", fieldValues.pincode),
    };

    const lookupRaw = isExistingDonor ? normalizeText(fieldValues.lookup) : "";
    const lookupMethod = lookupRaw.includes("@") ? "email" : "mobile";
    const additionalFieldsPayload = {};
    additionalFields.forEach((field) => {
      additionalFieldsPayload[field.key] = normalizeAdditionalFieldValue(
        field.type,
        additionalFieldValues[field.key] ?? field.defaultValue ?? "",
      );
    });

    // With the type buttons off, every line takes the Donation Category field.
    const fieldCategory = isNonZakatOnlyEnforced
      ? "Non-Zakat"
      : normalizeText(fieldValues.donationCategory) || "Non-Zakat";
    const schemesPayload = selectedSchemeEntries.map((entry) => ({
      schemeId: entry.schemeId,
      schemeName: entry.schemeName,
      category: entry.category || fieldCategory,
      amount: entry.amount,
      quantity: entry.quantity,
      subtotal: entry.subtotal,
    }));
    const lineCategories = schemesPayload.map((entry) => entry.category);

    const effectivePurpose =
      selectedSchemeEntries.length > 1
        ? selectedSchemeEntries
            .map((e) => `${e.schemeName} (Qty: ${e.quantity})`)
            .join(", ")
        : selectedSchemeEntries.length === 1
          ? selectedSchemeEntries[0].schemeName
          : "";

    // The payment route takes each line's own type; this one is for older
    // routes and must be a single type.
    const resolvedCategory = lineCategories[0] || fieldCategory;
    const effectiveZakat = lineCategories.includes("Zakat") ? "Yes" : "No";
    const effectiveInterestMoney = lineCategories.includes("Interest Money") ? "Yes" : "No";

    // Purpose ID is deliberately not sent: it must never be persisted.
    const payload = {
      amount: payableAmount,
      currency: paymentSettings.currency || "INR",
      purpose: effectivePurpose,
      schemes: schemesPayload,
      donationCategory: resolvedCategory,
      zakat: effectiveZakat,
      interestMoney: effectiveInterestMoney,
      studentsCount: isSingleScheme
        ? String(singleSchemeEntry.quantity)
        : normalizeText(fieldValues.studentsCount),
      note: normalizeText(fieldValues.note),
      donor,
      additionalFields: additionalFieldsPayload,
      termsAccepted: false,
      source: "DonateNow",
      donorType: isExistingDonor ? "existing" : "new",
      pagePath:
        typeof window !== "undefined"
          ? `${window.location.pathname}${window.location.search}`
          : "",
      lookup: {
        query: lookupRaw,
        method: lookupRaw ? lookupMethod : "none",
        matched: lookupState.found,
        lookupToken: lookupState.verificationToken || "",
        verificationProof: lookupState.verificationProof || "",
      },
      purposeRuleSnapshot: {
        purpose: stripPurposeId(selectedPurpose),
        hiddenFields: Array.from(hiddenFields),
        disabledFields: Array.from(disabledFields),
        requiredFields: Array.from(requiredFields),
      },
      paymentSettingsSnapshot: paymentSettings,
    };

    const pressed = document.activeElement;
    // The button is switched off while sending, which drops the keyboard to the top of the page.
    const giveBack = () => window.setTimeout(() => document.activeElement === document.body && pressed?.focus?.({ preventScroll: true }), 60);
    setSubmitting(true);
    try {
      const response = await fetch("/api/payment/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();

      if (!response.ok) {
        notification.error({
          message: "Submission failed",
          description:
            data?.error || copy.errorMessage || "Failed to initiate payment",
          placement: "bottomRight",
        });
        if (data?.code === "VERIFICATION_EXPIRED") {
          // Back to the code step; the edited details stay in the form.
          setLookupState((previous) => ({
            ...previous,
            verified: false,
            verificationProof: "",
            reverify: true,
          }));
          setVerificationValues(getInitialVerificationState());
        } else if (data?.code === "LOOKUP_EXPIRED") {
          lastLookedUpRef.current = "";
          setLookupState(getInitialLookupState());
          setVerificationValues(getInitialVerificationState());
        }
        setSubmitting(false);
        giveBack();
        return;
      }

      notification.success({
        message: "Success",
        description: copy.successMessage || "Redirecting to payment gateway...",
        placement: "bottomRight",
      });

      setEncData(data);
    } catch (error) {
      notification.error({
        message: "Submission failed",
        description: copy.errorMessage || "Something went wrong",
        placement: "bottomRight",
      });
      setSubmitting(false);
      giveBack();
    }
  };

  const fieldOptions = useMemo(
    () =>
      DONATE_NOW_BASE_FIELDS.reduce((acc, item) => {
        const config = fieldConfig[item.key] || item;
        if (isSelectField(config)) {
          acc[item.key] = config.options.map((option) => ({
            label: option.label,
            value: option.value,
          }));
        }
        return acc;
      }, {}),
    [fieldConfig],
  );
  const orderedAllFields = useMemo(() => {
    if (Array.isArray(normalizedConfig.fields) && normalizedConfig.fields.length > 0) {
      return normalizedConfig.fields;
    }
    return DONATE_NOW_BASE_FIELDS;
  }, [normalizedConfig.fields]);

  const orderedMainFields = useMemo(() => {
    const textareaKeys = new Set(["address", "note"]);
    return orderedAllFields.filter((field) => !textareaKeys.has(field.key));
  }, [orderedAllFields]);

  const orderedTextareaFields = useMemo(() => {
    const textareaKeys = new Set(["address", "note"]);
    return orderedAllFields.filter((field) => textareaKeys.has(field.key));
  }, [orderedAllFields]);

  const renderBaseField = (baseField, options = {}) => {
    const { colPropsOverride } = options;
    const key = baseField.key;
    const config = fieldConfig[key] || baseField;
    if (!isBaseFieldVisible(key)) return null;

    const isProfileKey = DONOR_PROFILE_FIELD_KEYS.includes(key);
    const required = key === "lookup" ? true : requiredFields.has(key);
    const disabled =
      key === "lookup"
        ? lookupState.loading
        : isProfileKey
          ? disabledFields.has(key) || !canEditProfileFields
          : disabledFields.has(key) || !canUseDonationFields;
    // A typed Other Amount is shown from where it's kept. fieldValues gets it one
    // step later, which dropped digits and moved the cursor while typing.
    const value =
      key === "amount" && isCustomSingleAmount
        ? otherAmounts[singleSchemeEntry.category] || ""
        : (fieldValues[key] ?? "");
    const placeholder = config.placeholder || "";
    const error = errors[key];
    const isFullWidth = key === "lookup" ? false : config.width === "full";
    const colProps =
      colPropsOverride ||
      (isFullWidth ? FORM_GRID_FULL_COL_PROPS : FORM_GRID_COL_PROPS);
    const fieldLabel =
      key === "studentsCount"
        ? getQuantityFieldLabel(selectedPurpose)
        : config.label;

    if (key === "purpose") {
      // Purpose is hidden when several schemes are selected (the summary
      // lists them), so here it shows the one selected scheme, if any.
      const purposeValue = selectedPurpose?.id || undefined;

      return (
        <Col key={key} {...colProps}>
          <FieldWrap>
            <FieldLabel htmlFor={fieldDomId(key)}>
              {fieldLabel}
              {required ? <span className="req">*</span> : null}
            </FieldLabel>
            <FieldSelect
              {...fieldA11y(key, error)}
              size="large"
              value={purposeValue}
              onChange={(nextPurposeId) => selectPurpose(nextPurposeId)}
              status={error ? "error" : ""}
              placeholder={placeholder || "Select purpose"}
              options={selectablePurposes
                .filter((purpose) =>
                  isPurposeOfferedForType(purpose, singleSchemeEntry?.category || donationCategory),
                )
                .map((purpose) => ({
                  label: purpose.name,
                  value: purpose.id,
                }))}
              disabled={disabled}
            />
            {error ? <FieldError id={fieldErrorId(key)}>{error}</FieldError> : null}
          </FieldWrap>
        </Col>
      );
    }

    if (isSelectField(config)) {
      const isStudentsField = key === "studentsCount";
      const isDonationCategory = key === "donationCategory";
      const isFieldDisabled = key === "lookup" ? lookupState.loading : disabled;

      let selectOptions = fieldOptions[key] || [];
      if (isDonationCategory) {
        if (!selectOptions || selectOptions.length === 0) {
          selectOptions = DONATION_CATEGORY_OPTIONS;
        }
        if (isNonZakatOnlyEnforced) {
          selectOptions = selectOptions.map((opt) => ({
            ...opt,
            disabled: opt.value !== "Non-Zakat",
          }));
        }
      }

      // The quantity field is hidden when several schemes are selected.
      const selectValue =
        isStudentsField && isSingleScheme
          ? String(singleSchemeEntry?.quantity || value || "1")
          : isDonationCategory && isNonZakatOnlyEnforced
            ? "Non-Zakat"
            : value || undefined;

      const selectPlaceholder = isDonationCategory
        ? placeholder || "Select Donation Category"
        : placeholder || (config.label ? `Select ${config.label}` : "Select");

      return (
        <Col key={key} {...colProps}>
          <FieldWrap>
            <FieldLabel htmlFor={fieldDomId(key)}>
              {fieldLabel}
              {required ? <span className="req">*</span> : null}
            </FieldLabel>
            <FieldSelect
              {...fieldA11y(key, error)}
              size="large"
              value={selectValue}
              onChange={(nextValue) => handleFieldValue(key, nextValue ?? "")}
              status={error ? "error" : ""}
              placeholder={selectPlaceholder}
              options={selectOptions}
              allowClear={!isStudentsField && !(isDonationCategory && isNonZakatOnlyEnforced)}
              disabled={isFieldDisabled}
              onBlur={() => {
                if (key === "lookup") {
                  performLookup(value, { showValidationError: true });
                }
              }}
            />
            {isDonationCategory && isNonZakatOnlyEnforced ? (
              <CategoryRestrictionNotice>
                <span className="notice-icon">ℹ️</span>
                <span>
                  <strong>
                    {nonZakatRestrictedScheme?.schemeName ||
                      "High Cost Education Scholarship"}
                  </strong>{" "}
                  accepts Non-Zakat donations only.
                </span>
              </CategoryRestrictionNotice>
            ) : null}
            {error ? <FieldError id={fieldErrorId(key)}>{error}</FieldError> : null}
          </FieldWrap>
        </Col>
      );
    }

    if (key === "address" || key === "note") {
      return (
        <Col key={key} {...(colPropsOverride || FORM_TEXTAREA_COL_PROPS)}>
          <FieldWrap>
            <FieldLabel htmlFor={fieldDomId(key)}>
              {fieldLabel}
              {required ? <span className="req">*</span> : null}
            </FieldLabel>
            <AddressTextArea
              {...fieldA11y(key, error)}
              autoComplete={AUTOFILL[key]}
              value={value}
              placeholder={placeholder}
              disabled={disabled}
              onChange={(event) => handleFieldValue(key, event.target.value)}
            />
            {error ? <FieldError id={fieldErrorId(key)}>{error}</FieldError> : null}
          </FieldWrap>
        </Col>
      );
    }

    return (
      <Col key={key} {...colProps}>
        <FieldWrap>
          <FieldLabel htmlFor={fieldDomId(key)}>
            {fieldLabel}
            {required ? <span className="req">*</span> : null}
          </FieldLabel>
          <FieldInput
            {...fieldA11y(key, error)}
            type={
              key === "amount" || key === "studentsCount" ? "number" : "text"
            }
            inputMode={
              key === "amount"
                ? "decimal"
                : key === "studentsCount" ||
                    key === "mobile" ||
                    key === "pincode"
                  ? "numeric"
                  : key === "email"
                    ? "email"
                    : "text"
            }
            autoComplete={AUTOFILL[key]}
            min={key === "amount" ? "0.01" : undefined}
            max={key === "amount" ? String(MAX_ONLINE_DONATION_AMOUNT) : undefined}
            step={key === "amount" ? "0.01" : undefined}
            // Characters a mobile / pincode can never contain are dropped as
            // they are typed, so a "phone" keypad plus this filter makes an
            // invalid value unrepresentable rather than merely rejected.
            // Room for "+91" and spaces; saved pages hold 10, which cuts them.
            maxLength={key === "mobile" ? MOBILE_TYPED_LENGTH : config.maxLength || undefined}
            value={value}
            placeholder={placeholder}
            // Not switched off while looking up: that takes the cursor away in the middle of typing.
            readOnly={key === "lookup" && lookupState.loading}
            disabled={key !== "lookup" && disabled}
            onChange={(event) => {
              handleFieldValue(key, sanitizeFieldInput(key, event.target.value));
              if (key === "lookup" && isExistingDonor && lookupSettings.enabled) {
                scheduleLookup(event.target.value);
              }
            }}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                key === "lookup" &&
                isExistingDonor &&
                lookupSettings.enabled
              ) {
                event.preventDefault();
                performLookup(event.target.value || fieldValues[key], {
                  showValidationError: true,
                });
              }
            }}
            onBlur={(event) => {
              if (key === "lookup" && isExistingDonor && lookupSettings.enabled) {
                performLookup(event.target.value || fieldValues[key], {
                  showValidationError: true,
                });
              }
            }}
          />
          {key === "amount" && isAmountFromSchemes ? (
            <FieldHint>Worked out from the schemes you selected.</FieldHint>
          ) : null}
          {error ? <FieldError id={fieldErrorId(key)}>{error}</FieldError> : null}
        </FieldWrap>
      </Col>
    );
  };

  const handleMobilePrimaryAction = () => {
    setMobileCartDrawerOpen(false);
    if (detailsInView) {
      handleSubmit();
    } else {
      showDonorDetails();
    }
  };

  // One scheme line in the donation summary: the mobile drawer and the
  // desktop summary above the Donate button both use it.
  const renderSummaryItem = (entry) => {
    const isCustomAmount = entry.isOther;
    const showQuantity = !entry.isOther && canChangeQuantity(entry.purpose);
    const lineName = entry.isOther ? OTHER_AMOUNT_LABEL : entry.schemeName;
    const lineLabel = entry.category ? `${lineName} (${entry.category})` : lineName;
    return (
      <DrawerItemCard key={entry.key}>
        <div className="item-header-row">
          <h4 className="item-title">{lineName}</h4>
          <button
            type="button"
            className="item-remove-btn"
            title="Remove scheme"
            aria-label={`Remove ${lineLabel}`}
            onClick={() => handleRemoveLine(entry.key)}
          >
            ✕
          </button>
        </div>
        <div className="item-details-row">
          {isCustomAmount ? (
            <OtherAmountInput
              prefix="₹"
              inputMode="decimal"
              size="small"
              placeholder="Enter amount"
              aria-label={`Amount for ${lineLabel}`}
              value={otherAmounts[entry.category] || ""}
              onChange={(event) => handleOtherAmount(entry.category, event.target.value)}
            />
          ) : (
            <span className="item-unit-price">{`${formatInr(entry.amount)} each`}</span>
          )}
          {showQuantity ? (
            <div className="item-qty-controls">
              <button
                type="button"
                className="qty-btn"
                disabled={entry.quantity <= 1}
                onClick={(e) => handleUpdateQuantity(entry.key, -1, e)}
                aria-label={`Decrease quantity for ${lineLabel}`}
              >
                -
              </button>
              <span className="qty-value" aria-live="polite">
                {entry.quantity}
              </span>
              <button
                type="button"
                className="qty-btn"
                disabled={entry.quantity >= MAX_SCHEME_QUANTITY}
                onClick={(e) => handleUpdateQuantity(entry.key, 1, e)}
                aria-label={`Increase quantity for ${lineLabel}`}
              >
                +
              </button>
            </div>
          ) : null}
          <span className="item-subtotal">{formatInr(entry.subtotal) || "-"}</span>
        </div>
      </DrawerItemCard>
    );
  };

  // The donation split by type, so the donor sees what is Zakat and what is
  // Non-Zakat before paying. Without the type buttons it is one plain list.
  const summaryGroups = typeSelectorOn
    ? donationTypeSelector.options
        .map((category) => {
          const entries = selectedSchemeEntries.filter((entry) => entry.category === category);
          return {
            category,
            entries,
            total: entries.reduce((sum, entry) => sum + entry.subtotal, 0),
          };
        })
        .filter((group) => group.entries.length > 0)
    : [];
  // The desktop summary lays each group's lines out in a grid; the mobile
  // drawer keeps one scrolling list with the groups inside it.
  const renderSummaryLines = (variant) => {
    const itemsClass = variant === "drawer" ? "drawer-group-items" : "summary-items";
    const lines = typeSelectorOn ? (
      summaryGroups.map((group) => (
        <SummaryGroup key={group.category} aria-label={`${group.category} schemes`}>
          <div className="group-head">
            <span className="group-name">{group.category}</span>
            <span className="group-total">{formatInr(group.total) || "-"}</span>
          </div>
          <div className={itemsClass}>{group.entries.map(renderSummaryItem)}</div>
        </SummaryGroup>
      ))
    ) : variant === "drawer" ? (
      selectedSchemeEntries.map(renderSummaryItem)
    ) : (
      <div className="summary-items">{selectedSchemeEntries.map(renderSummaryItem)}</div>
    );
    return variant === "drawer" ? <DrawerItemsList>{lines}</DrawerItemsList> : lines;
  };

  const codeStep = Boolean(verificationValues.challengeId);
  const onVerifyEnter = (event, action) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    action();
  };

  const summaryCategoryText = typeSelectorOn
    ? joinCategories(selectedSchemeEntries.map((entry) => entry.category)) ||
      donationCategory ||
      "Not chosen yet"
    : isNonZakatOnlyEnforced
      ? "Non-Zakat"
      : donationCategory || "Not chosen yet";
  const linesPerType = selectedSchemeEntries.reduce((counts, entry) => {
    counts[entry.category] = (counts[entry.category] || 0) + 1;
    return counts;
  }, {});
  const otherAmountPurpose = selectablePurposes.find(
    (purpose) => purpose.id === DONATE_NOW_OTHER_PURPOSE_ID,
  );

  const visiblePurposeCards = renderedPurposes.filter((purpose) => isPurposeOfferedForType(purpose));

  const mobilePrimaryContent = !detailsInView ? (
    <>
      Enter Details <ArrowRightOutlined aria-hidden="true" />
    </>
  ) : submitting ? (
    copy.donateButtonProcessingText || "Processing..."
  ) : (
    copy.donateButtonText || "Donate Now"
  );

  return (
    <FullWidthBackground className={sectionBgClassName} $managedStyle={sectionBgStyle}>
      <PageContainer $managedStyle={pageContainerBgStyle}>
        <DonatePageMobileOverrides />
        <div
          ref={donateRootRef}
          className={`fable-section ${selectedCount > 0 ? "has-mobile-cart" : ""}`}
        >
        <div className="visually-hidden" role="status">{spokenTotal}</div>
        {paidOrderId !== null ? (
          <DonationSuccessPanel
            orderId={paidOrderId}
            historyHref={historyLink?.href || "/my-donations"}
            onClose={() => setPaidOrderId(null)}
          />
        ) : null}
        {(titleEnabled || subTitleEnabled) && (mainTitle || subTitle) ? (
          <Row gutter={[16, 16]}>
            <Col span={24} className="mb-4">
              {subTitleEnabled && subTitle ? (
                <SubTitle
                  style={subTitleColor ? { color: subTitleColor } : undefined}
                >
                  {subTitle}
                </SubTitle>
              ) : null}
              {titleEnabled && mainTitle ? (
                <MainTitle color={titleColor}>{renderHighlightedTitle(mainTitle, props)}</MainTitle>
              ) : null}
            </Col>
          </Row>
        ) : null}

        <Row gutter={[20, 20]} align="top" justify="center">
          <Col span={24}>
            <LeftColumn>
              <PurposePanel>
                {typeSelectorOn ? (
                  <DonationTypeBar role="group" aria-label="Type of donation">
                    {donationTypeSelector.options.map((value) => {
                      const Icon = DONATION_TYPE_ICONS[value] || AppstoreOutlined;
                      const label =
                        DONATION_CATEGORY_OPTIONS.find((option) => option.value === value)
                          ?.label || value;
                      const isActive = donationCategory === value;
                      const count = linesPerType[value] || 0;
                      return (
                        <button
                          key={value}
                          type="button"
                          className={isActive ? "is-active" : ""}
                          aria-pressed={isActive}
                          aria-label={
                            count
                              ? `${label}, ${count} selected`
                              : label
                          }
                          onClick={() => handleDonationTypeChange(value)}
                        >
                          <Icon />
                          <span>{label}</span>
                          {count ? (
                            <span className="type-count" aria-hidden="true">
                              {count}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </DonationTypeBar>
                ) : null}
                {typeSelectorOn && donationTypeSelector.options.length > 1 ? (
                  <TypeBarHint>
                    You can add schemes under more than one type. They&apos;re
                    paid together and listed by type in your donation.
                  </TypeBarHint>
                ) : null}
                {visiblePurposeCards.length === 0 ? (
                  <NoSchemesNote>
                    No schemes are listed under {donationCategory || "this type"}. Please
                    choose another type.
                  </NoSchemesNote>
                ) : null}
                <PurposeGrid>
                  {visiblePurposeCards.map((purpose) => {
                    const lineKey = cartKey(cartCategory, purpose.id);
                    const isSelected = Boolean(selectedSchemes[lineKey]);
                    const currentQty = selectedSchemes[lineKey] || 1;
                    return (
                      <PurposeCard
                        key={purpose.id}
                        data-scheme-card=""
                        $active={isSelected}
                        $cardBg={cardBg}
                        $cardBorder={cardBorder}
                        $cardTitleColor={cardTitleColor}
                        $cardAmountColor={cardAmountColor}
                        $cardDescColor={cardDescColor}
                        $cardHoverBg={cardHoverBg}
                        $cardHoverBorder={cardHoverBorder}
                        $cardHoverText={cardHoverText}
                        $cardHoverAmount={cardHoverAmount}
                        $cardActiveBg={cardActiveBg}
                        $cardActiveBorder={cardActiveBorder}
                        $cardActiveText={cardActiveText}
                        $cardActiveAmount={cardActiveAmount}
                        $pkgActiveColor={pkgActiveColor}
                        onClick={() => handleToggleScheme(purpose.id)}
                      >
                        <CardChoice {...cardChoiceProps(purpose.id, isSelected)}>
                        {purpose.cardIcon ? (
                          <CardIconWrap
                            $active={isSelected}
                            $pkgActiveColor={cardActiveBg}
                          >
                            <CardIcon
                              src={purpose.cardIcon}
                              alt={
                                purpose.cardTitle ||
                                purpose.name ||
                                "Donation purpose icon"
                              }
                              loading="lazy"
                            />
                          </CardIconWrap>
                        ) : (
                          <CardIconWrap
                            $active={isSelected}
                            $pkgActiveColor={cardActiveBg}
                            aria-hidden="true"
                          >
                            {(() => {
                              const SchemeIcon = getSchemeIcon(purpose);
                              return <SchemeIcon className="scheme-icon" />;
                            })()}
                          </CardIconWrap>
                        )}
                        <h4>{purpose.cardTitle || purpose.name}</h4>
                        <div className="amount">
                          {purpose.cardAmountText ||
                            formatInr(purpose.defaultAmount)}
                        </div>
                        {purpose.cardDescription ? (
                          <p>{purpose.cardDescription}</p>
                        ) : null}
                        </CardChoice>
                        {isSelected && canChangeQuantity(purpose) ? (
                          <CardQuantityWrap
                            onClick={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                          >
                            <span className="qty-label">Quantity</span>
                            <div className="qty-controls">
                              <button
                                type="button"
                                className="qty-btn qty-minus"
                                aria-label={`Decrease quantity for ${purpose.cardTitle || purpose.name}`}
                                onClick={(e) =>
                                  handleUpdateQuantity(lineKey, -1, e)
                                }
                                disabled={currentQty <= 1}
                              >
                                -
                              </button>
                              <span className="qty-value">{currentQty}</span>
                              <button
                                type="button"
                                className="qty-btn qty-plus"
                                aria-label={`Increase quantity for ${purpose.cardTitle || purpose.name}`}
                                onClick={(e) =>
                                  handleUpdateQuantity(lineKey, 1, e)
                                }
                                disabled={currentQty >= MAX_SCHEME_QUANTITY}
                              >
                                +
                              </button>
                            </div>
                          </CardQuantityWrap>
                        ) : null}
                      </PurposeCard>
                    );
                  })}
                  {otherAmountPurpose ? (() => {
                    const lineKey = cartKey(cartCategory, otherAmountPurpose.id);
                    const isSelected = Boolean(selectedSchemes[lineKey]);
                    const typeText = typeSelectorOn && donationCategory ? ` (${donationCategory})` : "";
                    return (
                      <PurposeCard
                        key="other-amount"
                        data-scheme-card=""
                        data-other-amount=""
                        $active={isSelected}
                        $cardBg={cardBg}
                        $cardBorder={cardBorder}
                        $cardTitleColor={cardTitleColor}
                        $cardAmountColor={cardAmountColor}
                        $cardDescColor={cardDescColor}
                        $cardHoverBg={cardHoverBg}
                        $cardHoverBorder={cardHoverBorder}
                        $cardHoverText={cardHoverText}
                        $cardHoverAmount={cardHoverAmount}
                        $cardActiveBg={cardActiveBg}
                        $cardActiveBorder={cardActiveBorder}
                        $cardActiveText={cardActiveText}
                        $cardActiveAmount={cardActiveAmount}
                        $pkgActiveColor={pkgActiveColor}
                        onClick={() => handleToggleScheme(otherAmountPurpose.id)}
                      >
                        <CardChoice {...cardChoiceProps(otherAmountPurpose.id, isSelected)}>
                        <CardIconWrap
                          $active={isSelected}
                          $pkgActiveColor={cardActiveBg}
                          aria-hidden="true"
                        >
                          <OtherAmountIcon className="scheme-icon" />
                        </CardIconWrap>
                        <h4>{OTHER_AMOUNT_LABEL}</h4>
                        <div className="amount">Any amount</div>
                        <p>Give an amount of your choice{typeText ? ` as ${donationCategory}` : ""}.</p>
                        </CardChoice>
                        {isSelected ? (
                          <CardQuantityWrap
                            onClick={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                          >
                            <OtherAmountInput
                              prefix="₹"
                              inputMode="decimal"
                              placeholder="Enter amount"
                              aria-label={`Amount for ${OTHER_AMOUNT_LABEL}${typeText}`}
                              {...fieldA11y("otherAmount", errors.otherAmount)}
                              value={otherAmounts[cartCategory] || ""}
                              onChange={(event) =>
                                handleOtherAmount(cartCategory, event.target.value)
                              }
                            />
                            {errors.otherAmount ? (
                              <FieldError id={fieldErrorId("otherAmount")}>
                                {errors.otherAmount}
                              </FieldError>
                            ) : null}
                          </CardQuantityWrap>
                        ) : null}
                      </PurposeCard>
                    );
                  })() : null}
                </PurposeGrid>
                {!errors.purpose && !errors.amount && amountLimitMessage ? (
                  <FieldError role="alert" style={{ textAlign: "center", marginTop: 8 }}>
                    {amountLimitMessage}
                  </FieldError>
                ) : null}
                {errors.purpose ? (
                  <FieldError role="alert" style={{ textAlign: "center", marginTop: 8 }}>
                    {errors.purpose}
                  </FieldError>
                ) : null}
              </PurposePanel>

              <FormPanel
                id="donate-now-details-section"
                ref={detailsPanelRef}
                tabIndex={-1}
                onBlur={checkOnLeave}
              >
                <PanelTitle style={{ color: formHeadingColor }}>
                  {copy.formTitle || "Details"}
                </PanelTitle>
                {copy.formSubtitle ? (
                  <PanelSubTitle>{copy.formSubtitle}</PanelSubTitle>
                ) : null}

                {isExistingDonor &&
                lookupState.found &&
                lookupSettings.showMaskedPreview ? (
                  <LookupInfo>
                    <div className="lookup-title">
                      Returning donor recognized
                    </div>
                    <div className="lookup-line">
                      Mobile:{" "}
                      <strong>{lookupState?.masked?.mobile || "-"}</strong>
                    </div>
                    <div className="lookup-line">
                      Email:{" "}
                      <strong>{lookupState?.masked?.email || "-"}</strong>
                    </div>
                    {lookupState.verified && lookupState.lastDonation?.amount ? (
                      <div className="lookup-line">
                        Last donation:{" "}
                        <strong>
                          {formatInr(lookupState.lastDonation.amount)} (
                          {lookupState.lastDonation.purpose || "N/A"})
                        </strong>
                      </div>
                    ) : null}
                  </LookupInfo>
                ) : null}

                {isExistingDonor &&
                lookupState.found &&
                repeatOffer &&
                !sameCart(selectedSchemes, repeatOffer.cart) ? (
                  <RepeatOffer>
                    <span>
                      Last time you gave to <strong>{repeatOffer.label}</strong>.
                    </span>
                    <button type="button" onClick={() => applyCart(repeatOffer.cart)}>
                      Repeat last donation
                    </button>
                  </RepeatOffer>
                ) : null}

                {/* Donor Type & Main Form Fields */}
                <Row gutter={[20, 10]}>
                  <Col {...FORM_GRID_COL_PROPS}>
                    <FieldWrap>
                      <FieldLabel htmlFor={fieldDomId("donorType")}>
                        Donor Type
                        <span className="req">*</span>
                      </FieldLabel>
                      <FieldSelect
                        {...fieldA11y("donorType", errors.donorType)}
                        size="large"
                        value={donorType || undefined}
                        onChange={handleDonorTypeChange}
                        status={errors.donorType ? "error" : ""}
                        placeholder="Select donor type"
                        options={DONOR_TYPE_OPTIONS}
                      />
                      {errors.donorType ? (
                        <FieldError id={fieldErrorId("donorType")}>{errors.donorType}</FieldError>
                      ) : null}
                      {historyLink?.enabled ? (
                        <HistoryLink href={historyLink.href}>
                          {historyLink.label}
                        </HistoryLink>
                      ) : null}
                    </FieldWrap>
                  </Col>

                  {orderedMainFields.map((fieldDef) =>
                    renderBaseField(fieldDef),
                  )}
                </Row>

                <Row gutter={[20, 10]}>
                  {orderedTextareaFields.map((fieldDef) =>
                    renderBaseField(fieldDef, {
                      colPropsOverride: FORM_TEXTAREA_COL_PROPS,
                    }),
                  )}
                </Row>

                <Row gutter={[20, 10]}>
                  {isExistingDonor && lookupState.found && !lookupState.verified ? (
                    <Col {...FORM_GRID_FULL_COL_PROPS}>
                      <VerificationPanel>
                        {lookupState.reverify ? (
                          <>
                            <h4>Verify Again to Keep Your Changes</h4>
                            <p>
                              Your verification ran out before you donated. Enter
                              your registered email and mobile number for a new
                              {" "}{VERIFICATION_CODE_LENGTH}-digit code. Your edited
                              details stay as they are.
                            </p>
                          </>
                        ) : (
                          <>
                            <h4>Verify Your Identity to See Your Details</h4>
                            <p>
                              For security, your saved details are masked. Enter your
                              registered email and mobile number and we&apos;ll email
                              you a {VERIFICATION_CODE_LENGTH}-digit code. Your full
                              details show once the code is checked.
                            </p>
                          </>
                        )}
                        <Row gutter={[12, 8]}>
                          <Col xs={24} md={12}>
                            <FieldLabel htmlFor={fieldDomId("verifyEmail")}>
                              Verification Email
                              <span className="req">*</span>
                            </FieldLabel>
                            <FieldInput
                              {...fieldA11y("verifyEmail", errors.verifyEmail)}
                              type="email"
                              value={verificationValues.email}
                              disabled={verifyingDonor || codeStep}
                              onKeyDown={(event) => onVerifyEnter(event, sendVerificationCode)}
                              placeholder="Enter registered email"
                              onChange={(event) =>
                                handleVerificationValue(
                                  "email",
                                  event.target.value,
                                )
                              }
                            />
                            {errors.verifyEmail ? (
                              <FieldError id={fieldErrorId("verifyEmail")}>{errors.verifyEmail}</FieldError>
                            ) : null}
                          </Col>
                          <Col xs={24} md={12}>
                            <FieldLabel htmlFor={fieldDomId("verifyMobile")}>
                              Verification Mobile
                              <span className="req">*</span>
                            </FieldLabel>
                            <FieldInput
                              {...fieldA11y("verifyMobile", errors.verifyMobile)}
                              type="text"
                              inputMode="numeric"
                              maxLength={MOBILE_TYPED_LENGTH}
                              value={verificationValues.mobile}
                              disabled={verifyingDonor || codeStep}
                              onKeyDown={(event) => onVerifyEnter(event, sendVerificationCode)}
                              placeholder="Enter registered mobile"
                              onChange={(event) =>
                                handleVerificationValue(
                                   "mobile",
                                   cleanMobileInput(event.target.value),
                                )
                              }
                            />
                            {errors.verifyMobile ? (
                              <FieldError id={fieldErrorId("verifyMobile")}>{errors.verifyMobile}</FieldError>
                            ) : null}
                          </Col>
                          {codeStep ? (
                            <Col xs={24} md={12}>
                              <FieldLabel htmlFor={fieldDomId("verifyCode")}>
                                Verification Code
                                <span className="req">*</span>
                              </FieldLabel>
                              <FieldInput
                                {...fieldA11y("verifyCode", errors.verifyCode)}
                                ref={codeInputRef}
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                maxLength={VERIFICATION_CODE_LENGTH}
                                value={verificationValues.code}
                                placeholder={`Enter the ${VERIFICATION_CODE_LENGTH}-digit code`}
                                disabled={verifyingDonor}
                                onKeyDown={(event) => onVerifyEnter(event, verifyExistingDonor)}
                                onChange={(event) =>
                                  handleVerificationValue(
                                    "code",
                                    toDigits(event.target.value).slice(
                                      0,
                                      VERIFICATION_CODE_LENGTH,
                                    ),
                                  )
                                }
                              />
                              {errors.verifyCode ? (
                                <FieldError id={fieldErrorId("verifyCode")}>{errors.verifyCode}</FieldError>
                              ) : null}
                            </Col>
                          ) : null}
                        </Row>
                        <div role="status">
                          {codeStep ? (
                            <p className="code-message">{verificationValues.codeMessage}</p>
                          ) : null}
                        </div>
                        {errors.donorVerification ? (
                          <FieldError>{errors.donorVerification}</FieldError>
                        ) : null}
                        <VerifyActions>
                          <VerifyButton
                            type="button"
                            disabled={verifyingDonor}
                            onClick={codeStep ? verifyExistingDonor : sendVerificationCode}
                          >
                            {codeStep
                              ? verifyingDonor
                                ? "Please wait..."
                                : "Verify & Show My Details"
                              : verifyingDonor
                                ? "Sending code..."
                                : "Email Me a Code"}
                          </VerifyButton>
                          {codeStep ? (
                            <>
                              <button
                                type="button"
                                className="verify-link"
                                disabled={verifyingDonor || codeResendIn > 0}
                                onClick={sendVerificationCode}
                              >
                                {codeResendIn > 0
                                  ? `Resend code in ${codeResendIn}s`
                                  : "Resend code"}
                              </button>
                              <button
                                type="button"
                                className="verify-link"
                                disabled={verifyingDonor}
                                onClick={changeVerificationContact}
                              >
                                Change email or mobile
                              </button>
                            </>
                          ) : null}
                        </VerifyActions>
                      </VerificationPanel>
                    </Col>
                  ) : null}

                  {canUseDonationFields
                    ? additionalFields.map((extraField) => {
                        const errorKey = `additional:${extraField.key}`;
                        const error = errors[errorKey];
                        const isSelect = extraField.type === "select";
                        const currentValue =
                          additionalFieldValues[extraField.key] ??
                          extraField.defaultValue ??
                          "";
                        const options = String(extraField.optionsCsv || "")
                          .split(",")
                          .map((item) => item.trim())
                          .filter(Boolean);

                        return (
                          <Col key={extraField.key} {...FORM_GRID_COL_PROPS}>
                            <FieldWrap>
                              <FieldLabel htmlFor={fieldDomId(errorKey)}>
                                {extraField.label}
                                {extraField.required ? (
                                  <span className="req">*</span>
                                ) : null}
                              </FieldLabel>
                              {isSelect ? (
                                <FieldSelect
                                  {...fieldA11y(errorKey, error)}
                                  size="large"
                                  value={currentValue || undefined}
                                  onChange={(nextValue) =>
                                    handleAdditionalValue(
                                      extraField.key,
                                      nextValue,
                                    )
                                  }
                                  options={options.map((option) => ({
                                    label: option,
                                    value: option,
                                  }))}
                                  placeholder={
                                    extraField.placeholder ||
                                    `Select ${extraField.label}`
                                  }
                                  disabled={extraField.disabled}
                                />
                              ) : extraField.type === "textarea" ? (
                                <FieldTextArea
                                  {...fieldA11y(errorKey, error)}
                                  value={currentValue}
                                  onChange={(event) =>
                                    handleAdditionalValue(
                                      extraField.key,
                                      event.target.value,
                                    )
                                  }
                                  placeholder={extraField.placeholder}
                                  disabled={extraField.disabled}
                                />
                              ) : (
                                <FieldInput
                                  {...fieldA11y(errorKey, error)}
                                  type={
                                    extraField.type === "number"
                                      ? "number"
                                      : "text"
                                  }
                                  value={currentValue}
                                  onChange={(event) =>
                                    handleAdditionalValue(
                                      extraField.key,
                                      event.target.value,
                                    )
                                  }
                                  placeholder={extraField.placeholder}
                                  disabled={extraField.disabled}
                                />
                              )}
                              {error ? <FieldError id={fieldErrorId(errorKey)}>{error}</FieldError> : null}
                            </FieldWrap>
                          </Col>
                        );
                      })
                    : null}
                </Row>

                {selectedCount > 0 ? (
                  <DesktopDonationSummary aria-label="Your donation">
                    <div className="summary-head">
                      <h4>Your donation</h4>
                      <span className="summary-count">
                        {selectedCount} {selectedCount === 1 ? "scheme" : "schemes"}
                      </span>
                    </div>
                    {renderSummaryLines("desktop")}
                    <div className="summary-foot">
                      <span>
                        Donation type: <strong>{summaryCategoryText}</strong>
                      </span>
                      <span className="summary-total">
                        Total <strong>{formatInr(payableAmount) || "-"}</strong>
                      </span>
                    </div>
                    {amountLimitMessage ? (
                      <SummaryLimitNote>{amountLimitMessage}</SummaryLimitNote>
                    ) : null}
                  </DesktopDonationSummary>
                ) : null}

                <ButtonRow>
                  {paymentSettings.enableQrButton && qrImageUrl ? (
                    <QrButton
                      type="button"
                      style={{ color: qrBtnText, borderColor: qrBtnBorder }}
                      onClick={() => window.open(qrImageUrl, "_blank")}
                    >
                      {copy.qrButtonText || "Donate Now with QR"}
                    </QrButton>
                  ) : null}
                  <DonateButton
                    type="button"
                    $replacedOnMobile={selectedCount > 0}
                    style={{
                      background: donateButtonBg,
                      color: donateButtonText,
                    }}
                    // Clickable before a donor type is chosen, as on mobile:
                    // the click says what's missing instead of a grey button.
                    disabled={submitting}
                    onClick={handleSubmit}
                  >
                    {submitting
                      ? copy.donateButtonProcessingText || "Processing..."
                      : copy.donateButtonText || "Donate Now"}
                  </DonateButton>
                </ButtonRow>
              </FormPanel>

              {copy.footerBannerText || copy.footerBannerImage ? (
                <FooterBanner
                  style={{
                    backgroundColor: copy.footerBannerBgColor || "#111111",
                    ...(copy.footerBannerImage
                      ? {
                          backgroundImage: `url(${copy.footerBannerImage})`,
                          backgroundSize: "cover",
                          backgroundPosition: "center",
                        }
                      : {}),
                  }}
                >
                  {copy.footerBannerText?.includes(
                    "80G of Income Tax Act 1961.",
                  ) ? (
                    <>
                      <span>Your Donation to MESCO Exempt Under Section</span>
                      <strong>80G of Income Tax Act 1961.</strong>
                    </>
                  ) : (
                    copy.footerBannerText
                  )}
                </FooterBanner>
              ) : null}
            </LeftColumn>
          </Col>
        </Row>

        {encData && encData.provider !== "razorpay" ? (
          <form
            ref={gatewayFormRef}
            method="POST"
            action={encData.gatewayUrl}
            style={{ display: "none" }}
          >
            <input type="hidden" name="encRequest" value={encData.encRequest} />
            <input
              type="hidden"
              name="access_code"
              value={encData.accessCode}
            />
          </form>
        ) : null}

        {/* Mobile sticky donation summary and expandable drawer */}
        {selectedCount > 0 ? (
          <>
            <MobileStickyCartBar role="region" aria-label="Your donation">
              <CartSummaryToggle
                type="button"
                onClick={() => setMobileCartDrawerOpen((open) => !open)}
                aria-expanded={mobileCartDrawerOpen}
                aria-haspopup="dialog"
                aria-label={`Your donation is ${formatInr(payableAmount)}. View summary`}
              >
                <div className="cart-badge-row">
                  <HeartFilled className="cart-icon" aria-hidden="true" />
                  <span className="cart-count">
                    {selectedCount} {selectedCount === 1 ? "Scheme" : "Schemes"}
                    {totalCalculatedQuantity > 0 ? (
                      <span className="cart-qty"> • Qty: {totalCalculatedQuantity}</span>
                    ) : null}
                  </span>
                </div>
                <div className="cart-amount-row">
                  <span className="cart-total-amount">
                    {formatInr(payableAmount)}
                  </span>
                  <span className="cart-breakdown-trigger">
                    <span className="cart-summary-label">View Summary</span>
                    <UpOutlined aria-hidden="true" />
                  </span>
                </div>
              </CartSummaryToggle>

              <CartProceedBtn
                type="button"
                disabled={submitting}
                onClick={handleMobilePrimaryAction}
              >
                {mobilePrimaryContent}
              </CartProceedBtn>
            </MobileStickyCartBar>

            {mobileCartDrawerOpen ? (
              <>
                <MobileCartDrawerOverlay
                  onClick={() => setMobileCartDrawerOpen(false)}
                  aria-hidden="true"
                />
                <MobileCartDrawerSheet
                  ref={cartDrawerRef}
                  tabIndex={-1}
                  style={{ outline: "none" }}
                  onKeyDown={(event) => event.key === "Escape" && setMobileCartDrawerOpen(false)}
                  role="dialog"
                  aria-modal="true"
                  aria-label="Your donation summary"
                >
                  <DrawerDragHandle />
                  <DrawerHeader>
                    <div className="drawer-title-group">
                      <h3>Your Donation</h3>
                      <span className="drawer-count-badge">
                        {selectedCount} {selectedCount === 1 ? "Scheme" : "Schemes"}
                      </span>
                    </div>
                    <DrawerCloseBtn
                      type="button"
                      onClick={() => setMobileCartDrawerOpen(false)}
                      aria-label="Close donation summary"
                    >
                      ✕
                    </DrawerCloseBtn>
                  </DrawerHeader>

                  {isNonZakatOnlyEnforced ? (
                    <DrawerNZAlert>
                      <span className="alert-icon">ℹ️</span>
                      <span>
                        <strong>
                          {nonZakatRestrictedScheme?.schemeName ||
                            "High Cost Education Scholarship"}
                        </strong>{" "}
                        accepts Non-Zakat donations only.
                      </span>
                    </DrawerNZAlert>
                  ) : null}

                  {renderSummaryLines("drawer")}

                  <DrawerSummarySection>
                    <div className="summary-row">
                      <span className="summary-label">Donation type:</span>
                      <span className="summary-val category-badge">
                        {summaryCategoryText}
                      </span>
                    </div>
                    {totalCalculatedQuantity > 0 ? (
                      <div className="summary-row">
                        <span className="summary-label">Total Quantity:</span>
                        <span className="summary-val">
                          {totalCalculatedQuantity} {totalCalculatedQuantity === 1 ? "unit" : "units"}
                        </span>
                      </div>
                    ) : null}
                    <div className="summary-row total-row">
                      <span className="total-label">Total Amount:</span>
                      <span className="total-value">
                        {formatInr(payableAmount)}
                      </span>
                    </div>
                    {amountLimitMessage ? (
                      <SummaryLimitNote>{amountLimitMessage}</SummaryLimitNote>
                    ) : null}
                  </DrawerSummarySection>

                  <DrawerFooterAction>
                    <DrawerProceedBtn
                      type="button"
                      disabled={submitting}
                      onClick={handleMobilePrimaryAction}
                    >
                      {mobilePrimaryContent}
                    </DrawerProceedBtn>
                  </DrawerFooterAction>
                </MobileCartDrawerSheet>
              </>
            ) : null}
          </>
        ) : null}
        </div>
      </PageContainer>
    </FullWidthBackground>
  );
}

const LeftColumn = styled.div`
  width: 100%;
  margin: 0 auto;
`;

const FormPanel = styled.div`
  background: #ffffff;
  border: 1px solid rgba(229, 231, 235, 1);
  border-radius: 10px;
  padding: 32px 40px 30px;
  box-shadow: 0 0 5px rgba(0, 0, 0, 0.05);
  outline: none;
  @media (max-width: 767px) {
    padding: 18px 14px 16px;
    border-radius: 10px;
  }
`;

const PurposePanel = styled.div`
  background: transparent;
  border: 0;
  border-radius: 0;
  padding: 0;
  margin-bottom: 22px;
  box-shadow: none;
  @media (max-width: 767px) {
    margin-bottom: 16px;
  }
`;

const PanelTitle = styled.h3`
  margin: 0 0 12px;
  font-size: 24px;
  line-height: 1.1;
  font-weight: 700;
  @media (max-width: 991px) {
    font-size: 22px;
  }
  @media (max-width: 640px) {
    font-size: 21px;
  }
`;

const PanelSubTitle = styled.p`
  margin: 0 0 18px;
  color: rgba(0, 0, 0, 0.65);
  font-size: 14px;
  line-height: 1.55;
`;

const LookupInfo = styled.div`
  margin-bottom: 14px;
  padding: 12px;
  border-radius: 10px;
  border: 1px solid rgba(15, 105, 0, 0.18);
  background: rgba(29, 140, 23, 0.08);
  .lookup-title {
    font-size: 13px;
    font-weight: 700;
    color: #126f15;
    margin-bottom: 4px;
  }
  .lookup-line {
    font-size: 12px;
    color: #1f2920;
    line-height: 1.5;
  }
`;

const RepeatOffer = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 14px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px dashed #cbd5e1;
  background: #ffffff;
  font-size: 13px;
  color: #1f2937;

  button {
    padding: 6px 14px;
    border: 1px solid var(--primary-text-color, #c0322a);
    border-radius: 999px;
    background: transparent;
    color: var(--primary-text-color, #c0322a);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  button:hover,
  button:focus-visible {
    background: var(--primary-text-color, #c0322a);
    color: #ffffff;
  }
`;

const VerificationPanel = styled.div`
  margin-bottom: 16px;
  padding: 14px 14px 12px;
  border-radius: 10px;
  border: 1px solid rgba(224, 60, 51, 0.25);
  background: rgba(224, 60, 51, 0.05);
  h4 {
    margin: 0 0 6px;
    font-size: 14px;
    font-weight: 700;
    color: #7f1f1b;
  }
  p {
    margin: 0 0 12px;
    color: rgba(0, 0, 0, 0.72);
    font-size: 12px;
    line-height: 1.5;
  }
  .code-message {
    margin: 10px 0 0;
    font-size: 13px;
  }
`;

const VerifyActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  margin-top: 10px;
  .verify-link {
    border: 0;
    padding: 6px 0;
    background: none;
    color: ${getTextColor("primary")};
    font-size: 13px;
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }
  .verify-link:disabled {
    color: rgba(0, 0, 0, 0.6);
    text-decoration: none;
    cursor: not-allowed;
  }
`;

const VerifyButton = styled.button`
  min-height: 40px;
  border-radius: 999px;
  border: 1px solid ${getColor("primary")};
  background: #ffffff;
  color: var(--primary-text-color);
  padding: 0 16px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  &:disabled {
    opacity: 0.7;
    cursor: not-allowed;
  }
`;

const FieldWrap = styled.div`
  margin-bottom: 16px;
  ${(props) => (props.$sectionStart ? "margin-top: 16px;" : "")}
`;


const FieldLabel = styled.label`
  display: block;
  margin-bottom: 7px;
  font-size: 14px;
  font-weight: 600;
  color: #1d1f21;
  .req {
    color: var(--primary-text-color);
    margin-left: 3px;
  }
`;

const FIELD_CONTROL_HEIGHT = "44px";

const FieldInput = styled.input`
  width: 100%;
  height: ${FIELD_CONTROL_HEIGHT};
  min-height: ${FIELD_CONTROL_HEIGHT};
  border-radius: 10px;
  border: 1px solid rgba(42, 40, 62, 0.1);
  padding: 0 13px;
  outline: none;
  font-size: 14px;
  line-height: 1.4;
  box-sizing: border-box;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
  &:focus {
    border-color: ${getColor("primary")};
    box-shadow: 0 0 0 2px rgba(224, 60, 51, 0.1);
  }
  &:disabled {
    background: rgba(0, 0, 0, 0.04);
    cursor: not-allowed;
  }
`;

const FieldTextArea = styled.textarea`
  width: 100%;
  min-height: 52px;
  border-radius: 10px;
  border: 1px solid rgba(42, 40, 62, 0.1);
  padding: 10px 13px;
  outline: none;
  resize: vertical;
  font-size: 14px;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
  &:focus {
    border-color: ${getColor("primary")};
    box-shadow: 0 0 0 2px rgba(224, 60, 51, 0.1);
  }
`;

const AddressTextArea = styled(FieldTextArea)`
  min-height: 96px;
  line-height: 1.45;
`;

const FieldSelect = styled(Select)`
  width: 100%;
  height: ${FIELD_CONTROL_HEIGHT};

  &.ant-select-single {
    height: ${FIELD_CONTROL_HEIGHT};
  }

  &.ant-select-single .ant-select-selector {
    height: ${FIELD_CONTROL_HEIGHT} !important;
    min-height: ${FIELD_CONTROL_HEIGHT} !important;
    border-radius: 10px !important;
    box-sizing: border-box !important;
    display: flex !important;
    align-items: center !important;
    border: 1px solid rgba(42, 40, 62, 0.1) !important;
    padding-inline: 12px !important;
    padding-right: 36px !important;
    font-size: 14px !important;
  }
  &.ant-select-single .ant-select-selector .ant-select-selection-item,
  &.ant-select-single .ant-select-selector .ant-select-selection-placeholder {
    display: flex;
    align-items: center;
    height: 100% !important;
    line-height: 1.4 !important;
    font-size: 14px !important;
  }

  &.ant-select-single .ant-select-selection-search {
    display: flex;
    align-items: center;
    inset-block: 0 !important;
  }

  &.ant-select-single:not(.ant-select-customize-input)
    .ant-select-selector
    .ant-select-selection-search-input {
    height: 100% !important;
    line-height: 1.4 !important;
    font-size: 14px !important;
  }

  .ant-select-arrow {
    width: 18px;
    height: 18px;
    top: 50% !important;
    inset-inline-end: 11px !important;
    margin-top: 0 !important;
    transform: translateY(-50%);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    pointer-events: none;
  }

  .ant-select-arrow .anticon,
  .ant-select-arrow svg {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
  }

  .ant-select-clear {
    top: 50% !important;
    margin-top: 0 !important;
    transform: translateY(-50%);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  &.ant-select-focused .ant-select-selector,
  &.ant-select-open .ant-select-selector {
    border-color: ${getColor("primary")} !important;
    box-shadow: 0 0 0 2px rgba(224, 60, 51, 0.1) !important;
  }
`;

const FieldError = styled.div.attrs({
  role: "alert",
  "data-donate-error": "true",
})`
  margin-top: 6px;
  color: ${getTextColor("primary")};
  font-size: 12px;
`;

// The over-the-limit note in the desktop summary and the mobile drawer. The
// one under the scheme cards is the announced alert, so this one isn't.
const SummaryLimitNote = styled.p`
  margin: 8px 0 0;
  color: #c0322a;
  font-size: 12px;
  line-height: 1.45;
`;

// `&&` doubles the class so it beats the global `.fable-section a` reset.
const HistoryLink = styled.a`
  && {
    display: inline-block;
    margin-top: 6px;
    font-size: 13px;
    font-weight: 600;
    color: var(--primary-text-color, #c0322a);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  &&:hover,
  &&:focus-visible {
    color: #b8302a;
  }
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 16px;
  flex-wrap: wrap;
  @media (max-width: 575px) {
    justify-content: stretch;
    > button {
      width: 100%;
    }
  }
`;

const DonateButton = styled.button`
  border: none;
  border-radius: 28px;
  min-height: 48px;
  font-size: 14px;
  font-weight: 700;
  min-width: 135px;
  padding: 0 20px;
  cursor: pointer;
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
  &:hover {
    opacity: 0.93;
    transform: translateY(-1px);
  }
  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
    transform: none;
  }
  /* The sticky bar carries this action on mobile once a scheme is selected. */
  ${({ $replacedOnMobile }) =>
    $replacedOnMobile ? "@media (max-width: 768px) { display: none; }" : ""}
`;

const QrButton = styled.button`
  border: 1px solid;
  border-radius: 28px;
  min-height: 48px;
  font-size: 14px;
  font-weight: 700;
  min-width: 199px;
  padding: 0 20px;
  background: transparent;
  cursor: pointer;
`;

const PurposeGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 14px;
  @media (max-width: 1399px) {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
  @media (max-width: 1199px) {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 12px;
  }
  @media (max-width: 991px) {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  @media (max-width: 767px) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }
  @media (max-width: 575px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  @media (max-width: 420px) {
    grid-template-columns: 1fr;
  }
`;

const CardQuantityWrap = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.15);
  box-sizing: border-box;
  z-index: 2;

  .qty-label {
    font-size: 11px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.85);
    line-height: 1;
    user-select: none;
  }

  .qty-controls {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }

  .qty-btn {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 15px;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    transition:
      opacity 0.15s ease,
      transform 0.1s ease,
      background-color 0.15s ease;
    padding: 0;
    user-select: none;

    &:active {
      transform: scale(0.92);
    }
  }

  .qty-minus {
    background: rgba(255, 255, 255, 0.22);
    color: #ffffff;
    &:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.35);
    }
    &:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }
  }

  .qty-plus {
    background: #E03C33;
    color: #ffffff;
    &:hover {
      background: #c82e25;
    }
  }

  .qty-value {
    font-size: 13px;
    font-weight: 700;
    color: #ffffff;
    min-width: 14px;
    text-align: center;
    line-height: 1;
    user-select: none;
  }

  /* In the middle on phones: the chat button floats over the right end. */
  @media (max-width: 575px) {
    justify-content: center;
    gap: 14px;
  }

  @media (max-width: 991px) {
    padding-top: 6px;
    .qty-controls {
      gap: 4px;
    }
    /* Big enough for a thumb. */
    .qty-btn {
      width: 30px;
      height: 30px;
      font-size: 16px;
    }
    .qty-label {
      font-size: 10px;
    }
    .qty-value {
      font-size: 12px;
    }
  }
`;

const CardChoice = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: 100%;
  &:focus {
    outline: none;
  }
`;

const PurposeCard = styled.div`
  border: 1px solid
    ${(props) =>
      props.$active
        ? props.$cardActiveBorder || props.$cardBorder || "rgba(224, 60, 51, 0.2)"
        : props.$cardBorder || "rgba(224, 60, 51, 0.2)"};
  background: ${(props) =>
    props.$active
      ? props.$cardActiveBg || props.$pkgActiveColor || "#fbebeb"
      : props.$cardBg || "#ffffff"};
  border-radius: 10px;
  text-align: center;
  padding: 14px 10px 10px;
  min-height: 228px;
  height: 100%;
  box-sizing: border-box;
  cursor: pointer;
  user-select: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 4px;
  box-shadow: none;
  overflow: hidden;
  position: relative;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;
  @media (max-width: 1199px) {
    min-height: 228px;
  }
  @media (max-width: 991px) {
    min-height: 200px;
    padding: 12px 8px 10px;
  }
  @media (max-width: 767px) {
    min-height: 195px;
    padding: 10px 8px 8px;
  }
  @media (max-width: 575px) {
    min-height: 180px;
  }
  &:after {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background: #E03C33;
  }
  /* The ring goes round the whole card: inside it, overflow would cut it off. */
  &:has(> [role="button"]:focus-visible) {
    outline: 2px solid ${getColor("primary")};
    outline-offset: 2px;
  }
  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: ${(props) =>
        props.$active
          ? props.$cardActiveBorder || props.$cardBorder || "rgba(224, 60, 51, 0.35)"
          : props.$cardHoverBorder || "rgba(224, 60, 51, 0.35)"};
      background: ${(props) =>
        props.$active
          ? props.$cardActiveBg || props.$pkgActiveColor || "#fbebeb"
          : props.$cardHoverBg || "#fff6f5"};
      ${(props) =>
        !props.$active && props.$cardHoverText
          ? `
        h4 {
          color: ${props.$cardHoverText} !important;
        }
        p {
          color: ${props.$cardHoverText} !important;
        }
      `
          : ""}
      ${(props) =>
        !props.$active && props.$cardHoverAmount
          ? `
        .amount {
          color: ${props.$cardHoverAmount} !important;
        }
      `
          : !props.$active && props.$cardHoverText
            ? `
        .amount {
          color: ${props.$cardHoverText} !important;
        }
      `
            : ""}
    }
  }
  h4 {
    margin: 0;
    color: ${(props) =>
      props.$active
        ? props.$cardActiveText || props.$cardTitleColor || "rgba(38, 42, 44, 0.9)"
        : props.$cardTitleColor || "rgba(38, 42, 44, 0.9)"};
    font-size: 14px;
    line-height: 1.3;
    font-weight: 700;
    text-align: center;
    transition: color 0.15s ease;
    @media (max-width: 991px) {
      font-size: 13px;
      line-height: 1.25;
    }
  }
  .amount {
    color: ${(props) =>
      props.$active
        ? props.$cardActiveAmount ||
          props.$cardActiveText ||
          props.$cardAmountColor ||
          "#C0322A"
        : props.$cardAmountColor || "#C0322A"};
    font-size: 14px;
    font-weight: 700;
    line-height: 1.3;
    transition: color 0.15s ease;
    @media (max-width: 991px) {
      font-size: 13px;
    }
  }
  p {
    margin: 0;
    color: ${(props) =>
      props.$active
        ? props.$cardActiveText || props.$cardDescColor || "rgba(38, 42, 44, 0.9)"
        : props.$cardDescColor || "rgba(38, 42, 44, 0.9)"};
    font-size: 12px;
    line-height: 1.3;
    text-align: center;
    transition: color 0.15s ease;
    @media (max-width: 991px) {
      font-size: 11px;
      line-height: 1.25;
    }
  }
`;

const CardIconWrap = styled.span`
  width: 36px;
  height: 36px;
  border-radius: 999px;
  background: ${(props) =>
    props.$active
      ? (props.$pkgActiveColor
        ? `linear-gradient(135deg, ${props.$pkgActiveColor} 0%, #7b1c1c 100%)`
        : "linear-gradient(135deg, #a92d26 0%, #7b1c1c 100%)")
      : "#8b1a1a"};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;

  .scheme-icon {
    color: #ffffff;
    font-size: 18px;
  }
`;

const CardIcon = styled.img`
  width: 18px;
  height: 18px;
  object-fit: contain;
  filter: brightness(0) invert(1);
`;

const FooterBanner = styled.div`
  margin-top: 18px;
  border-radius: 10px;
  min-height: 176px;
  color: #ffffff;
  display: flex;
  align-items: center;
  align-content: center;
  flex-wrap: wrap;
  padding: 14px 20px;
  font-size: 24px;
  font-weight: 700;
  line-height: 1.5;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.3);
  overflow-wrap: anywhere;
  strong {
    color: #E03C33;
    width: 100%;
    display: block;
  }
  span {
    width: 100%;
    display: block;
  }
  @media (max-width: 991px) {
    min-height: 116px;
    font-size: 20px;
  }
  @media (max-width: 640px) {
    font-size: 19px; /* below 18.66px the red line is too faint on the dark banner */
    padding: 14px;
    min-height: 92px;
  }
`;

const FieldHint = styled.div`
  margin-top: 6px;
  color: rgba(42, 40, 62, 0.68);
  font-size: 12px;
  line-height: 1.4;
`;

// Zakat / Non-Zakat / Other buttons above the scheme cards. The active fill
// is the darker Primary Text red so white label text passes WCAG AA.
const DonationTypeBar = styled.div`
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
  width: fit-content;
  max-width: 100%;
  margin: 0 auto 22px;
  padding: 5px;
  border: 1px solid rgba(224, 60, 51, 0.35);
  border-radius: 999px;
  background: #ffffff;

  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 40px;
    min-width: 120px;
    padding: 0 20px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: #1d1f21;
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease;
  }

  button svg {
    font-size: 18px;
  }

  button:hover:not(.is-active) {
    background: rgba(224, 60, 51, 0.08);
  }

  button:focus-visible {
    outline: 2px solid var(--primary-text-color, #c0322a);
    outline-offset: 2px;
  }

  button.is-active {
    background: var(--primary-text-color, #c0322a);
    color: #ffffff;
  }

  .type-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 20px;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--primary-text-color, #c0322a);
    color: #ffffff;
    font-size: 12px;
    font-weight: 700;
    line-height: 1;
  }

  button.is-active .type-count {
    background: #ffffff;
    color: var(--primary-text-color, #c0322a);
  }

  @media (max-width: 575px) {
    width: 100%;
    border-radius: 14px;
    gap: 4px;
    padding: 4px;
    button {
      flex: 1 1 auto;
      min-width: 0;
      gap: 6px;
      padding: 0 8px;
      font-size: 14px;
    }
    button svg {
      font-size: 16px;
    }
  }
`;

const TypeBarHint = styled.p`
  margin: -12px auto 20px;
  max-width: 560px;
  text-align: center;
  font-size: 13px;
  color: rgba(42, 40, 62, 0.68);
`;

const OtherAmountField = styled.label`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  max-width: ${({ $small }) => ($small ? "150px" : "220px")};
  margin: 0 auto;
  padding: 0 10px;
  min-height: ${({ $small }) => ($small ? "32px" : "40px")};
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #ffffff;
  color: #111827;
  cursor: text;

  span {
    font-weight: 600;
  }

  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: none;
    background: transparent;
    font-size: ${({ $small }) => ($small ? "14px" : "15px")};
    color: inherit;
  }

  &:focus-within {
    border-color: var(--primary-text-color, #c0322a);
    box-shadow: 0 0 0 2px rgba(192, 50, 42, 0.15);
  }
`;

const SummaryGroup = styled.div`
  & + & {
    margin-top: 14px;
  }

  .group-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--primary-text-color, #c0322a);
  }

  .group-total {
    font-size: 14px;
    text-transform: none;
    letter-spacing: 0;
    color: #111827;
  }

  .drawer-group-items {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
`;

const NoSchemesNote = styled.p`
  margin: 0 0 16px;
  text-align: center;
  color: rgba(42, 40, 62, 0.68);
  font-size: 14px;
`;

// Desktop list of the selected schemes, above the Donate button. On mobile
// the sticky bar and its drawer show the same list instead.
const DesktopDonationSummary = styled.section`
  margin-top: 8px;
  padding: 16px 18px;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  background: #ffffff;

  .summary-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
  }

  .summary-head h4 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: #111827;
  }

  .summary-count {
    font-size: 13px;
    color: rgba(42, 40, 62, 0.68);
  }

  .summary-items {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 10px;
  }

  .summary-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px dashed #cbd5e1;
    font-size: 14px;
    color: #374151;
  }

  .summary-total {
    font-size: 15px;
  }

  .summary-total strong {
    margin-left: 6px;
    font-size: 20px;
    font-weight: 800;
    color: var(--primary-text-color, #c0322a);
  }

  @media (max-width: 768px) {
    display: none;
  }
`;

const CategoryRestrictionNotice = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 6px;
  padding: 8px 12px;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 8px;
  color: #991b1b;
  font-size: 12px;
  line-height: 1.45;

  .notice-icon {
    font-size: 14px;
    line-height: 1;
    flex-shrink: 0;
    margin-top: 1px;
  }

  strong {
    font-weight: 700;
    color: #7f1d1d;
  }
`;

const MobileStickyCartBar = styled.aside`
  display: none;

  @media (max-width: 768px) {
    display: flex;
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    /* Under the header (100), so the open phone menu covers it. */
    z-index: 86;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 16px calc(10px + env(safe-area-inset-bottom, 0px));
    background: #111827;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.35);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }
`;

const CartSummaryToggle = styled.button`
  background: transparent;
  border: none;
  padding: 0;
  text-align: left;
  cursor: pointer;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  color: #ffffff;
  font-family: inherit;

  .cart-badge-row {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 600;
    color: #f3f4f6;
    line-height: 1.2;

    .cart-icon {
      font-size: 13px;
      color: #f87171;
    }

    .cart-count {
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .cart-qty {
      font-size: 11px;
      font-weight: 500;
      color: #9ca3af;
    }
  }

  .cart-amount-row {
    display: flex;
    /* A total like ₹1,00,00,000 leaves no room for "View Summary" beside it. */
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 8px;

    .cart-total-amount {
      font-size: 18px;
      font-weight: 800;
      color: #ffffff;
      letter-spacing: -0.3px;
      line-height: 1.2;
    }

    .cart-breakdown-trigger {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 600;
      color: #d1d5db;
      white-space: nowrap;

      .anticon {
        font-size: 10px;
      }

      /* The whole area stays tappable; the chevron alone signals it on small phones. */
      @media (max-width: 374px) {
        .cart-summary-label {
          display: none;
        }
      }
    }
  }
`;

const CartProceedBtn = styled.button`
  flex-shrink: 0;
  min-height: 44px;
  /* Fixed red, not the CMS button colour: the saved colour is black, which
     would vanish against this dark bar. */
  background: linear-gradient(135deg, #e03c33 0%, #b91c1c 100%);
  color: #ffffff;
  font-weight: 700;
  font-size: 13px;
  padding: 10px 16px;
  border-radius: 8px;
  border: none;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 2px 8px rgba(224, 60, 51, 0.45);
  transition: transform 0.15s ease, opacity 0.15s ease;
  font-family: inherit;

  .anticon {
    margin-left: 4px;
    font-size: 11px;
  }

  &:active {
    transform: scale(0.96);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
    transform: none;
  }
`;

const MobileCartDrawerOverlay = styled.div`
  display: none;

  @media (max-width: 768px) {
    display: block;
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.65);
    z-index: 10000;
    backdrop-filter: blur(2px);
    -webkit-backdrop-filter: blur(2px);
  }
`;

const MobileCartDrawerSheet = styled.section`
  display: none;

  @media (max-width: 768px) {
    display: flex;
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    max-height: 85vh;
    background: #ffffff;
    z-index: 10001;
    border-top-left-radius: 20px;
    border-top-right-radius: 20px;
    box-shadow: 0 -10px 30px rgba(0, 0, 0, 0.3);
    flex-direction: column;
    overflow: hidden;
    animation: drawerSlideUp 0.28s cubic-bezier(0.16, 1, 0.3, 1);

    @keyframes drawerSlideUp {
      from {
        transform: translateY(100%);
      }
      to {
        transform: translateY(0);
      }
    }
  }
`;

const DrawerDragHandle = styled.div`
  width: 40px;
  height: 4px;
  background: #d1d5db;
  border-radius: 999px;
  margin: 10px auto 4px;
  flex-shrink: 0;
`;

const DrawerHeader = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 18px 12px;
  border-bottom: 1px solid #f3f4f6;
  flex-shrink: 0;

  .drawer-title-group {
    display: flex;
    align-items: center;
    gap: 8px;

    h3 {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
      color: #111827;
    }

    .drawer-count-badge {
      font-size: 11px;
      font-weight: 600;
      background: #fee2e2;
      color: #991b1b;
      padding: 2px 8px;
      border-radius: 999px;
    }
  }
`;

const DrawerCloseBtn = styled.button`
  background: #f3f4f6;
  border: none;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 700;
  color: #4b5563;
  cursor: pointer;
  transition: background 0.15s ease;

  &:active {
    background: #e5e7eb;
  }
`;

const DrawerNZAlert = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  background: #fef3c7;
  border: 1px solid #fcd34d;
  border-radius: 8px;
  padding: 10px 14px;
  margin: 12px 18px 0;
  font-size: 12px;
  line-height: 1.4;
  color: #92400e;
  flex-shrink: 0;

  .alert-icon {
    font-size: 14px;
    line-height: 1;
    flex-shrink: 0;
  }

  strong {
    font-weight: 700;
  }
`;

const DrawerItemsList = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 12px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  -webkit-overflow-scrolling: touch;
`;

const DrawerItemCard = styled.div`
  background: #f9fafb;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;

  .item-header-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;

    .item-title {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: #1f2937;
      line-height: 1.35;
      flex: 1;
    }

    .item-remove-btn {
      background: none;
      border: none;
      color: #4b5563;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
      padding: 2px 6px;
      border-radius: 4px;
      line-height: 1;

      &:hover {
        color: #ef4444;
        background: #fee2e2;
      }
    }
  }

  .item-details-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;

    .item-unit-price {
      font-size: 11px;
      color: #6b7280;
      font-weight: 500;
    }

    .item-qty-controls {
      display: flex;
      align-items: center;
      gap: 6px;
      background: #ffffff;
      border: 1px solid #d1d5db;
      border-radius: 6px;
      padding: 2px 4px;

      .qty-btn {
        background: none;
        border: none;
        width: 32px;
        height: 32px;
        border-radius: 4px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 14px;
        font-weight: 700;
        color: #374151;
        cursor: pointer;

        &:disabled {
          opacity: 0.35;
          cursor: not-allowed;
        }

        &:active:not(:disabled) {
          background: #f3f4f6;
        }
      }

      .qty-value {
        min-width: 20px;
        text-align: center;
        font-size: 12px;
        font-weight: 700;
        color: #111827;
      }
    }

    .item-subtotal {
      font-size: 13px;
      font-weight: 700;
      color: #111827;
      text-align: right;
      min-width: 70px;
    }
  }
`;

const DrawerSummarySection = styled.div`
  background: #f8fafc;
  border-top: 1px solid #e2e8f0;
  padding: 12px 18px 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex-shrink: 0;

  .summary-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 12px;
    color: #4b5563;

    .category-badge {
      background: #e0f2fe;
      color: #0369a1;
      padding: 2px 8px;
      border-radius: 4px;
      font-weight: 600;
      font-size: 11px;
    }
  }

  .total-row {
    border-top: 1px dashed #cbd5e1;
    margin-top: 4px;
    padding-top: 8px;

    .total-label {
      font-size: 14px;
      font-weight: 700;
      color: #0f172a;
    }

    .total-value {
      font-size: 16px;
      font-weight: 800;
      color: #b91c1c;
    }
  }
`;

const DrawerFooterAction = styled.div`
  padding: 10px 18px calc(14px + env(safe-area-inset-bottom, 0px));
  background: #ffffff;
  border-top: 1px solid #f1f5f9;
  flex-shrink: 0;
`;

const DrawerProceedBtn = styled.button`
  width: 100%;
  background: linear-gradient(135deg, #e03c33 0%, #b91c1c 100%);
  color: #ffffff;
  font-weight: 700;
  font-size: 14px;
  padding: 12px 18px;
  border-radius: 10px;
  border: none;
  cursor: pointer;
  text-align: center;
  box-shadow: 0 4px 12px rgba(224, 60, 51, 0.35);
  transition: transform 0.15s ease, opacity 0.15s ease;
  font-family: inherit;

  .anticon {
    margin-left: 4px;
  }

  &:active {
    transform: scale(0.98);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
    transform: none;
  }
`;

const DonatePageMobileOverrides = createGlobalStyle`
  @media (max-width: 768px) {
    /* When sticky cart is active on Donate Page: */
    body.has-mobile-cart-active {
      /* 1. Prevent footer text (copyright, legal links) from being covered by sticky cart */
      .appearance-footer,
      footer#contact,
      .footer-copyright-shell,
      .footer-bottom {
        padding-bottom: calc(84px + env(safe-area-inset-bottom, 0px)) !important;
      }

      /* 2. Chat Launcher - position cleanly above the sticky cart bar, still under the header */
      [data-chatbot-launcher] {
        bottom: calc(76px + env(safe-area-inset-bottom, 0px)) !important;
        right: 16px !important;
        z-index: 87 !important;
        transition: bottom 0.2s ease, opacity 0.2s ease, transform 0.2s ease !important;
      }

      /* 3. Scroll to top button - position above the chat launcher */
      .scroll-to-top-btn {
        bottom: calc(140px + env(safe-area-inset-bottom, 0px)) !important;
        right: 16px !important;
        z-index: 87 !important;
        transition: bottom 0.2s ease, opacity 0.2s ease, transform 0.2s ease !important;
      }

      /* 3b. Cookie banner - its buttons would otherwise sit behind the bar, and
         above the chat launcher it now shares this corner with */
      .mesco-cookie-banner {
        bottom: calc(76px + env(safe-area-inset-bottom, 0px)) !important;
        z-index: 10003 !important;
      }

      /* 3c'. Notifications popup - above the bar, so Not Now, Enable Alerts
         and its close button can all be tapped (the widget itself keeps
         clear of the chat and scroll-to-top buttons) */
      .mesco-push-root {
        bottom: calc(76px + env(safe-area-inset-bottom, 0px)) !important;
        z-index: 88 !important;
      }

      /* 3c. Notices (e.g. previous schemes not added) - above the bar
         rather than behind it */
      .ant-notification {
        z-index: 10004 !important;
      }
      .ant-notification-bottomRight,
      .ant-notification-bottom,
      .ant-notification-bottomLeft {
        bottom: calc(84px + env(safe-area-inset-bottom, 0px)) !important;
      }

      /* 4. Chat Window - float cleanly above sticky cart with higher z-index so Back/Home & Composer are 100% visible and interactive */
      [data-chatbot-window] {
        z-index: 10005 !important;
      }

      [data-chatbot-window][data-chatbot-expanded="false"] {
        bottom: calc(76px + env(safe-area-inset-bottom, 0px)) !important;
        right: 16px !important;
        left: 16px !important;
        width: calc(100vw - 32px) !important;
        height: min(66vh, calc(100vh - 170px)) !important;
        max-height: calc(100vh - 100px) !important;
      }

      [data-chatbot-window][data-chatbot-expanded="true"] {
        bottom: calc(76px + env(safe-area-inset-bottom, 0px)) !important;
        right: 16px !important;
        left: 16px !important;
        width: calc(100vw - 32px) !important;
        height: calc(100vh - 100px - env(safe-area-inset-bottom, 0px)) !important;
        max-height: calc(100vh - 100px) !important;
      }
    }

    /* When bottom cart drawer is open, hide floating launcher & scroll-to-top so they don't obstruct drawer sheet */
    body.has-mobile-cart-drawer-open [data-chatbot-launcher],
    body.has-mobile-cart-drawer-open .scroll-to-top-btn,
    body.has-mobile-cart-drawer-open .mesco-cookie-banner,
    body.has-mobile-cart-drawer-open .mesco-push-root {
      opacity: 0 !important;
      pointer-events: none !important;
      visibility: hidden !important;
    }
  }
`;

