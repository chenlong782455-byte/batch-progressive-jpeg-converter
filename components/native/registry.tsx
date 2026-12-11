import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import AboutPage from "./AboutPage";
import CheckoutPage from "./CheckoutPage";
import ContactPage from "./ContactPage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import TermsPage from "./TermsPage";
import HowItChecksPage from "./HowItChecksPage";
import ProgressiveJpegPage from "./ProgressiveJpegPage";
import ProgressiveToBaselinePage from "./ProgressiveToBaselinePage";
import BaselineToProgressiveJpegPage from "./BaselineToProgressiveJpegPage";
import CompareVayceTheimgappPage from "./CompareVayceTheimgappPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/about/": AboutPage,
  "/checkout/": CheckoutPage,
  "/contact/": ContactPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
  "/how-it-checks/": HowItChecksPage,
  "/progressive-jpeg/": ProgressiveJpegPage,
  "/progressive-to-baseline/": ProgressiveToBaselinePage,
  "/baseline-to-progressive-jpeg/": BaselineToProgressiveJpegPage,
  "/compare/vayce-theimgapp-convertft/": CompareVayceTheimgappPage,
};

