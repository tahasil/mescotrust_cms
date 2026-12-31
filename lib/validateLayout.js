import { connectDB } from "@/lib/db";
import Component from "@/models/Component";
import { validateOverviewOfOurWorkBackgroundImages } from "@/lib/overviewOfOurWorkImageValidation";
import { validateWelcometoMESCOImage } from "@/lib/welcometoMESCOImageValidation";
import {
  INNER_PAGE_HERO_REQUIRED_IMAGE_HEIGHT,
  INNER_PAGE_HERO_REQUIRED_IMAGE_WIDTH,
  validateInnerPageHeroBackgroundImage,
} from "@/lib/innerPageHeroImageValidation";
import { validateVideoPlayingCoverImage } from "@/lib/videoPlayingImageValidation";
import { validateHomeHeroSlideImages } from "@/lib/homeHeroImageValidation";
import { validateMarqueeImages } from "@/lib/marqueeImageValidation";
import { validateStoriesSliderImages } from "@/lib/storiesSliderImageValidation";
import { validatePhotoGalleryCoverImages } from "@/lib/photoGalleryImageValidation";
import { validateImpactShowcaseImages } from "@/lib/impactShowcaseImageValidation";
import { validateVolunteerMescoImage } from "@/lib/volunteerMescoImageValidation";
import { validateHelpingpeopleImage } from "@/lib/helpingpeopleImageValidation";
import { validateManagingCommitteeImage } from "@/lib/managingCommitteeImageValidation";
import { validateCommitteeMembersImages } from "@/lib/committeeMembersImageValidation";
import { validateManageSectionBackgroundImages } from "@/lib/manageSectionBackgroundImageValidation";
import { validateMissionImage, validateVisionImage } from "@/lib/visionMissionImageValidation";
import { validateCardsImages } from "@/lib/cardsImageValidation";
import { validateImageSliderImages } from "@/lib/imageSliderImageValidation";
import { validateImagesImage } from "@/lib/imagesImageValidation";
import { validateOverlayCardsImages } from "@/lib/overlayCardsImageValidation";
import { validateReportsImages } from "@/lib/reportsImageValidation";
import { validateAccordionImages } from "@/lib/accordionImageValidation";
const SHORT_CODE_REQUIRED_IMAGE_WIDTH = 1440;
const SHORT_CODE_REQUIRED_IMAGE_HEIGHT = 378;
const HOME_HERO_2_MIN_BACKGROUND_IMAGE_WIDTH = 1440;
const HOME_HERO_2_MIN_BACKGROUND_IMAGE_HEIGHT = 620;

function getManageSectionBackgroundValidationOptions(baseComponent) {
  if (baseComponent === "InnerPageHero") {
    return {
      requiredWidth: INNER_PAGE_HERO_REQUIRED_IMAGE_WIDTH,
      requiredHeight: INNER_PAGE_HERO_REQUIRED_IMAGE_HEIGHT,
    };
  }
  if (baseComponent === "ShortCode") {
    return {
      requiredWidth: SHORT_CODE_REQUIRED_IMAGE_WIDTH,
      requiredHeight: SHORT_CODE_REQUIRED_IMAGE_HEIGHT,
    };
  }
  if (baseComponent === "HomeHero2") {
    return {
      validationMode: "minimum",
      minWidth: HOME_HERO_2_MIN_BACKGROUND_IMAGE_WIDTH,
      minHeight: HOME_HERO_2_MIN_BACKGROUND_IMAGE_HEIGHT,
      requiredText: `minimum ${HOME_HERO_2_MIN_BACKGROUND_IMAGE_WIDTH} \u00D7 ${HOME_HERO_2_MIN_BACKGROUND_IMAGE_HEIGHT} px`,
    };
  }
  return {};
}

function getBlockBaseComponentFromError(errorText) {
  const text = String(errorText || "");
  const match = text.match(/Block\s+"([^"]+)"/);
  return match ? String(match[1] || "").trim() : "";
}

export function filterLayoutValidationErrors(
  errors,
  options = {},
) {
  const list = Array.isArray(errors) ? errors : [];
  const nonBlockingBaseComponents = Array.isArray(
    options?.nonBlockingBaseComponents,
  )
    ? options.nonBlockingBaseComponents
        .map((id) => String(id || "").trim())
        .filter(Boolean)
    : [];
  if (nonBlockingBaseComponents.length === 0) return list;

  const nonBlockingSet = new Set(nonBlockingBaseComponents);
  return list.filter((errorText) => {
    const baseComponent = getBlockBaseComponentFromError(errorText);
    return !baseComponent || !nonBlockingSet.has(baseComponent);
  });
}

export async function validateLayoutProps(layout) {
  const errors = [];
  if (!Array.isArray(layout) || layout.length === 0) return errors;

  await connectDB();
  const components = await Component.find({ active: true }).lean();
  const compMap = {};
  for (const c of components) compMap[c.baseComponent] = c;

  for (const block of layout) {
    const manageSectionBackgroundErrors =
      await validateManageSectionBackgroundImages(block?.props || {}, {
        labelPrefix: block?.instanceId
          ? `Block "${block.baseComponent}" (${block.instanceId})`
          : `Block "${block?.baseComponent || "Unknown"}"`,
        ...getManageSectionBackgroundValidationOptions(block?.baseComponent),
      });
    errors.push(...manageSectionBackgroundErrors);

    if (
      block?.baseComponent === "OverviewOfOurWork" ||
      block?.baseComponent === "AwardsRecognition"
    ) {
      const overviewErrors = await validateOverviewOfOurWorkBackgroundImages(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "OverviewOfOurWork"}"`,
        },
      );
      errors.push(...overviewErrors);
    }

    if (block?.baseComponent === "WelcometoMESCO") {
      const welcometoMESCOErrors = await validateWelcometoMESCOImage(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "WelcometoMESCO"}"`,
        },
      );
      errors.push(...welcometoMESCOErrors);
    }

    if (block?.baseComponent === "InnerPageHero") {
      const innerPageHeroErrors = await validateInnerPageHeroBackgroundImage(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "InnerPageHero"}"`,
        },
      );
      errors.push(...innerPageHeroErrors);
    }

    if (block?.baseComponent === "VideoPlaying") {
      const videoPlayingErrors = await validateVideoPlayingCoverImage(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "VideoPlaying"}"`,
        },
      );
      errors.push(...videoPlayingErrors);
    }

    if (block?.baseComponent === "HomeHero") {
      const homeHeroErrors = await validateHomeHeroSlideImages(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "HomeHero"}"`,
        },
      );
      errors.push(...homeHeroErrors);
    }

    if (block?.baseComponent === "Marquee") {
      const marqueeErrors = await validateMarqueeImages(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "Marquee"}"`,
        },
      );
      errors.push(...marqueeErrors);
    }

    if (block?.baseComponent === "StoriesSlider") {
      const storiesSliderErrors = await validateStoriesSliderImages(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "StoriesSlider"}"`,
        },
      );
      errors.push(...storiesSliderErrors);
    }

    if (block?.baseComponent === "PhotoGallery") {
      const photoGalleryErrors = await validatePhotoGalleryCoverImages(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "PhotoGallery"}"`,
        },
      );
      errors.push(...photoGalleryErrors);
    }

    if (block?.baseComponent === "ImpactShowcase") {
      const impactShowcaseErrors = await validateImpactShowcaseImages(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "ImpactShowcase"}"`,
        },
      );
      errors.push(...impactShowcaseErrors);
    }

    if (block?.baseComponent === "VolunteerMesco") {
      const volunteerMescoErrors = await validateVolunteerMescoImage(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "VolunteerMesco"}"`,
        },
      );
      errors.push(...volunteerMescoErrors);
    }

    if (block?.baseComponent === "Helpingpeople") {
      const helpingpeopleErrors = await validateHelpingpeopleImage(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "Helpingpeople"}"`,
        },
      );
      errors.push(...helpingpeopleErrors);
    }

    if (block?.baseComponent === "ManagingCommittee") {
      const managingCommitteeErrors = await validateManagingCommitteeImage(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "ManagingCommittee"}"`,
        },
      );
      errors.push(...managingCommitteeErrors);
    }

    if (block?.baseComponent === "CommitteeMembers") {
      const committeeMembersErrors = await validateCommitteeMembersImages(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "CommitteeMembers"}"`,
        },
      );
      errors.push(...committeeMembersErrors);
    }

    if (block?.baseComponent === "Accordion") {
      const accordionErrors = await validateAccordionImages(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "Accordion"}"`,
        },
      );
      errors.push(...accordionErrors);
    }

    if (block?.baseComponent === "Vision") {
      const visionErrors = await validateVisionImage(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "Vision"}"`,
        },
      );
      errors.push(...visionErrors);
    }

    if (block?.baseComponent === "Mission") {
      const missionErrors = await validateMissionImage(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "Mission"}"`,
        },
      );
      errors.push(...missionErrors);
    }

    if (block?.baseComponent === "Cards") {
      const cardsErrors = await validateCardsImages(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "Cards"}"`,
        },
      );
      errors.push(...cardsErrors);
    }

    if (
      block?.baseComponent === "ImageSlider" ||
      block?.baseComponent === "HomeHero2"
    ) {
      const imageSliderErrors = await validateImageSliderImages(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "ImageSlider"}"`,
        },
      );
      errors.push(...imageSliderErrors);
    }

    if (block?.baseComponent === "Images") {
      const imagesErrors = await validateImagesImage(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "Images"}"`,
        },
      );
      errors.push(...imagesErrors);
    }

    if (block?.baseComponent === "OverlayCards") {
      const overlayCardsErrors = await validateOverlayCardsImages(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "OverlayCards"}"`,
        },
      );
      errors.push(...overlayCardsErrors);
    }

    if (block?.baseComponent === "Reports") {
      const reportsErrors = await validateReportsImages(
        block?.props || {},
        {
          labelPrefix: block?.instanceId
            ? `Block "${block.baseComponent}" (${block.instanceId})`
            : `Block "${block?.baseComponent || "Reports"}"`,
        },
      );
      errors.push(...reportsErrors);
    }

    const comp = compMap[block.baseComponent];
    if (!comp?.propsSchema?.length) continue;

    const label = block.instanceId
      ? `Block "${block.baseComponent}" (${block.instanceId})`
      : `Block "${block.baseComponent}"`;

    for (const field of comp.propsSchema) {
      const val = block.props?.[field.key];
      if (field.required && (val === undefined || val === "")) {
        errors.push(`${label}: "${field.label || field.key}" is required`);
      }
      if (field.maxLength && typeof val === "string" && val.length > field.maxLength) {
        errors.push(`${label}: "${field.label || field.key}" exceeds max length ${field.maxLength}`);
      }
    }
  }
  return [...new Set(errors)];
}

/**
 * What stops these sections going live, in words for the person publishing, or
 * "" when nothing does. Only published pages are checked: a new section comes
 * with sample pictures that don't all have the right size, and refusing the
 * draft would block every other change on the page too.
 */
export async function getPublishProblem(layout) {
  const errors = filterLayoutValidationErrors(await validateLayoutProps(layout), {
    nonBlockingBaseComponents: ["PhotoGallery"],
  });
  if (!errors.length) return "";
  const list = errors.map((error) => error.replace(/^Block "([^"]+)"(?: \([^)]*\))?/, "$1 section"));
  // Nobody chose the picture a new section comes with, so say where it's from and what to do.
  const picture = list.some((text) => /\d\s*[×xX]\s*\d/.test(text)) ? " If you didn't choose that picture, it's the sample the section came with. Choose your own there: the editor crops it to the right size." : "";
  return `Fix this before the page can go live, or save it as a draft. ${list.join(" ")}${picture}`;
}
