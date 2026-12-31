"use client";

import { useEffect, useState } from "react";
import styled from "styled-components";
import { useRouter } from "next/navigation";
import { Row, Col } from "antd";
import { RightCircleFilled } from "@ant-design/icons";
import { getColor, getSmallButtonFill, PageContainer, ThemeButton } from "@/styles/Theme";
import CircularSlider from "@/components/site/CircularSlider";
import { renderHighlightedTitle } from "@/components/site/HighlightedTitle";

/**
 * Hero section styling matching mescotrust home index (lines 50–84):
 * background from Manage Section (image/color) or default image; h1 with icon + gradient span, paragraph, CTA button.
 */
const HomeContainer = styled.section`
  width: 100%;
  position: relative;
  padding: 12% 0px 0% 0px;
  ${(p) =>
    p.$bgType === "color" && p.$bgColor
      ? `background: ${p.$bgColor};`
      : `background: transparent url(${p.$bgImage || "/images/hero_bg.png"}) no-repeat top center; background-size: contain;`}
  h1 {
    margin: 0px;
    display: inline-block;
    color: ${getColor("black")};
    font-size: 48px;
    line-height: 56px;
    font-weight: 700;
    @media (max-width: 768px) {
      padding: 2% 0px 2% 0px;
      font-size: 30px;
      line-height: 40px;
    }
    @media (max-width: 576px) {
      padding: 16% 0px 0% 0px;
    }
    .heroIcon {
      position: absolute;
      margin-left: -36px;
      margin-top: -10px;
    }
    em:not(.heroIcon) {
      color: ${(p) => p.$highlightColor || getColor("primary")};
      font-style: normal;
    }
    .heroHighlightLine {
      background: ${(p) => p.$highlightColor || "linear-gradient(90deg, #E03C33 0%, #B92E27 100%)"};
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
    }
  }
  p {
    color: ${getColor("black")};
    font-size: 20px;
    line-height: 28px;
    font-weight: 400;
    @media (max-width: 768px) {
      font-size: 16px;
      line-height: 24px;
    }
  }
`;

/**
 * Site component: Home Hero 2.
 * Matches mescotrust src/pages/index.js lines 50–84: hero title, subtitle, CTA button, CircularSlider.
 * Props from theme/Component defaultProps; Manage Section and Title & Colors from EditForm.
 */
export default function HomeHero2(props) {
  const [isMobileView, setIsMobileView] = useState(false);
  const mainTitle = (props?.mainTitle ?? "Because Every Learner")
    .toString()
    .trim();
  const mainTitleHighlight = (props?.mainTitleHighlight ?? "Deserves Support")
    .toString()
    .trim();
  const subTitle = (props?.subTitle ?? "").toString().trim();
  const buttonText =
    props?.buttonText != null ? String(props.buttonText).trim() : "";
  const buttonHref =
    props?.buttonHref != null ? String(props.buttonHref).trim() : "";
  const shouldRenderButton = Boolean(buttonText && buttonHref);
  const heroIconUrl = (props?.heroIconUrl ?? "/images/hero-icon.svg")
    .toString()
    .trim();
  const sectionBgType = (props?.homeHero2SectionBgType ?? "default").toString();
  const sectionBgImage = (props?.homeHero2SectionBgImage ?? "")
    .toString()
    .trim();
  const sectionBgColorKey = (props?.homeHero2SectionBgColorKey ?? "")
    .toString()
    .trim();
  const sectionBgColor =
    sectionBgType === "color" && sectionBgColorKey
      ? getColor(sectionBgColorKey)
      : undefined;
  const heroBgImage =
    sectionBgType === "image" && sectionBgImage
      ? sectionBgImage
      : (props?.heroBgImageUrl ?? "/images/hero_bg.png").toString().trim();
  const buttonBgColorKey = (props?.homeHero2ButtonBgColorKey ?? "")
    .toString()
    .trim();
  const buttonTextColorKey = (props?.homeHero2ButtonTextColorKey ?? "")
    .toString()
    .trim();
  const highlightColor = props?.titleHighlightColorKey
    ? getColor(props.titleHighlightColorKey)
    : undefined;
  const buttonStyle =
    buttonBgColorKey || buttonTextColorKey
      ? {
          ...(buttonBgColorKey
            ? { background: getSmallButtonFill(buttonBgColorKey) }
            : {}),
          ...(buttonTextColorKey
            ? { color: getColor(buttonTextColorKey) }
            : {}),
        }
      : undefined;
  const sliderImages = Array.isArray(props?.homeHero2SliderImages)
    ? props.homeHero2SliderImages
        .map((s) => ({
          desktopSrc:
            s?.desktopSrc != null
              ? String(s.desktopSrc).trim()
              : s?.src != null
                ? String(s.src).trim()
                : s?.url != null
                  ? String(s.url).trim()
                  : "",
          mobileSrc:
            s?.mobileSrc != null ? String(s.mobileSrc).trim() : "",
          alt: s?.alt != null ? String(s.alt) : "Slider",
        }))
        .filter((s) => s.desktopSrc || s.mobileSrc)
    : [];
  const sliderSlideCount =
    props?.homeHero2SlideCount != null
      ? Number(props.homeHero2SlideCount)
      : undefined;
  const sliderAutoInterval =
    props?.homeHero2AutoInterval != null
      ? Number(props.homeHero2AutoInterval)
      : undefined;
  const sliderStepDeg =
    props?.homeHero2StepDeg != null
      ? Number(props.homeHero2StepDeg)
      : undefined;
  const sliderDuration =
    props?.homeHero2Duration != null
      ? Number(props.homeHero2Duration)
      : undefined;
  const sliderAutoplay = props?.homeHero2Autoplay !== false;
  const sliderDraggable = props?.homeHero2Draggable !== false;

  const router = useRouter();
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobileView(mq.matches);
    update();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);
  const buttonHrefLower = buttonHref.toLowerCase();
  const isExternal =
    buttonHrefLower.startsWith("http") ||
    buttonHrefLower.startsWith("mailto:") ||
    buttonHrefLower.startsWith("tel:");
  const onButtonClick = () => {
    if (!shouldRenderButton) return;
    if (isExternal) window.location.href = buttonHref;
    else router.push(buttonHref);
  };

  return (
    <HomeContainer
      $bgType={sectionBgType}
      $bgImage={sectionBgType === "image" ? heroBgImage : undefined}
      $bgColor={sectionBgColor}
      $highlightColor={highlightColor}
    >
      <PageContainer className="py-0">
        <Row gutter={[16, 16]}>
          <Col xs={24} className="text-center">
            <h1>
              <em className="heroIcon">
                <img
                  loading="lazy"
                  src={heroIconUrl || "/images/hero-icon.svg"}
                  alt="Hero Icon"
                />
              </em>
              {renderHighlightedTitle(mainTitle, props)} <br /> <span className="heroHighlightLine">{mainTitleHighlight}</span>
            </h1>
          </Col>
          <Col
            xs={{ span: 24, offset: 0 }}
            sm={{ span: 24, offset: 0 }}
            md={{ span: 24, offset: 0 }}
            lg={{ span: 12, offset: 6 }}
            className="text-center"
          >
            {subTitle ? <p>{subTitle}</p> : null}
          </Col>
          {shouldRenderButton ? (
            <Col xs={24} className="text-center">
              <ThemeButton
                type="button"
                size="large"
                onClick={onButtonClick}
                style={buttonStyle}
              >
                {buttonText} <RightCircleFilled />
              </ThemeButton>
            </Col>
          ) : null}
        </Row>
      </PageContainer>
      {sliderImages.length > 0 ? (
        <CircularSlider
          images={sliderImages.map((s) => ({
            src: isMobileView
              ? s.mobileSrc || s.desktopSrc
              : s.desktopSrc || s.mobileSrc,
            alt: s.alt,
          }))}
          slideCount={sliderSlideCount}
          autoInterval={sliderAutoplay ? sliderAutoInterval : 0}
          stepDeg={sliderStepDeg}
          duration={sliderDuration}
          draggable={sliderDraggable}
          sizePreset="portrait350x450"
          imageFit="contain"
        />
      ) : null}
    </HomeContainer>
  );
}
