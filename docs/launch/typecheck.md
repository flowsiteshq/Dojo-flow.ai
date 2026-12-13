# TypeScript check · unresolved issues

**Failing.** The same local compiler, installed package versions and ES2022 target reported 1,476 diagnostics on baseline `7032b0d` and 915 across 136 files in the review build. None of the final diagnostics were attributed directly to paths changed by the review. This does **not** exclude regressions in callers of a changed interface. Compare the before and after counts by file and inspect every increase. The check is not a runtime test.

The first group contains 189 diagnostics in files contributing code to a local esbuild dependency trace of the client and server entries (packages external, production defines). This is a prioritization aid, not an exact Vite bundle manifest. The second group includes tools, backup pages, tests and legacy workflows. Do not assume every unmatched file is unused.

To reproduce the review check run `npm run check` in the validation environment described in the [review](README.md). To compare the baseline use a separate checkout of the baseline with the same dependencies and run `tsc --noEmit --incremental false --target es2022`. Both use the repository's include and exclude rules, which omit most .test.ts files and scripts. Repeat with pinned dependencies in CI. Fix unresolved imports and identifiers, then verify payment and provider contracts and tenant-bound queries before cleaning up older screens.

## Trace matches

| File | Before | Review | Change |
|---|---:|---:|---:|
| `server/setupWizardRouter.ts` | 15 | 35 | +20 |
| `server/emailTemplatesRouter.ts` | 21 | 29 | +8 |
| `server/setupModeRouter.ts` | 10 | 15 | +5 |
| `client/src/pages/Students.tsx` | 9 | 10 | +1 |
| `client/src/components/BrandDnaPanel.tsx` | 8 | 8 | +0 |
| `server/kaiCommandRouter.ts` | 7 | 7 | +0 |
| `server/creditMiddleware.ts` | 6 | 6 | +0 |
| `client/src/components/FloorStudioScene.tsx` | 5 | 5 | +0 |
| `client/src/components/StudentEditForm.tsx` | 4 | 5 | +1 |
| `server/floorPlansRouter.ts` | 5 | 5 | +0 |
| `client/src/components/InfoPanel.tsx` | 4 | 4 | +0 |
| `client/src/components/StudentDetailsPanel.tsx` | 4 | 4 | +0 |
| `client/src/hooks/useKaiResponseParser.ts` | 4 | 4 | +0 |
| `server/classReminderService.ts` | 4 | 4 | +0 |
| `client/src/components/ResultsPanel.tsx` | 3 | 3 | +0 |
| `client/src/pages/Themes.tsx` | 3 | 3 | +0 |
| `server/_core/openai-provider.ts` | 3 | 3 | +0 |
| `server/ownerProfileRouter.ts` | 0 | 3 | +3 |
| `server/platformRouter.ts` | 3 | 3 | +0 |
| `client/src/components/KaiBar.tsx` | 2 | 2 | +0 |
| `client/src/components/ScheduleApprovalModal.tsx` | 2 | 2 | +0 |
| `client/src/components/kai/ManagementPanel.tsx` | 2 | 2 | +0 |
| `client/src/components/settings/PaymentsSettingsTab.tsx` | 2 | 2 | +0 |
| `client/src/hooks/useSubscriptionStatus.ts` | 2 | 2 | +0 |
| `client/src/pages/MarketingTest.tsx` | 2 | 2 | +0 |
| `client/src/pages/TestData.tsx` | 2 | 2 | +0 |
| `client/src/pages/ThemesTest.tsx` | 2 | 2 | +0 |
| `server/auth/passport.ts` | 2 | 2 | +0 |
| `server/kaiOnboardingRouter.ts` | 2 | 2 | +0 |
| `server/locationConfigRouter.ts` | 2 | 2 | +0 |
| `server/routers/organizations.ts` | 2 | 2 | +0 |
| `client/src/components/AddStudentModalContent.tsx` | 1 | 1 | +0 |
| `client/src/components/OwnerGoogleSignInButton.tsx` | 0 | 1 | +1 |
| `client/src/hooks/useAuth.ts` | 4 | 1 | -3 |
| `server/_core/sendgrid.ts` | 1 | 1 | +0 |
| `server/contextInjectionEngine.ts` | 1 | 1 | +0 |
| `server/googleAuthRouter.ts` | 1 | 1 | +0 |
| `server/smsReminderRouter.ts` | 1 | 1 | +0 |
| `server/storageProxyRouter.ts` | 1 | 1 | +0 |
| `server/stripe.ts` | 1 | 1 | +0 |

## Other reported files

| File | Before | Review | Change |
|---|---:|---:|---:|
| `client/src/pages/Students.backup.tsx` | 104 | 104 | +0 |
| `client/src/pages/StudentsRedesign.tsx` | 52 | 52 | +0 |
| `client/src/pages/Dashboard.tsx` | 46 | 46 | +0 |
| `server/deletionEndpoints.ts` | 35 | 35 | +0 |
| `client/src/pages/KioskStudioBuilder2.tsx` | 28 | 28 | +0 |
| `server/kai-metric-handler.ts` | 27 | 27 | +0 |
| `client/src/pages/KioskDesigner.tsx` | 23 | 23 | +0 |
| `client/src/components/StudentModal.tsx` | 20 | 20 | +0 |
| `client/src/pages/InstructorView.tsx` | 19 | 19 | +0 |
| `client/src/components/AutomationTabContent.tsx` | 8 | 16 | +8 |
| `client/src/pages/CRMDashboard.tsx` | 4 | 16 | +12 |
| `client/src/pages/Marketing.tsx` | 16 | 16 | +0 |
| `server/designTemplatesRouter.ts` | 16 | 16 | +0 |
| `client/src/components/KioskFlowScreens.backup.tsx` | 13 | 13 | +0 |
| `server/kaiConversationsRouter.ts` | 0 | 13 | +13 |
| `client/src/components/KaiChatStateful.tsx` | 10 | 10 | +0 |
| `client/src/components/Layout.tsx` | 10 | 10 | +0 |
| `client/src/components/StudioInstrumentsPanel.tsx` | 10 | 10 | +0 |
| `client/src/pages/FloorPlanBuilder.tsx` | 10 | 10 | +0 |
| `client/src/pages/KaiDashboard.tsx` | 9 | 9 | +0 |
| `server/routers/pcbank.ts` | 9 | 9 | +0 |
| `client/src/components/AccountCommandPanel.tsx` | 8 | 8 | +0 |
| `client/src/components/ThemeTabWithPresets.tsx` | 8 | 8 | +0 |
| `client/src/pages/FloorPlans.tsx` | 8 | 8 | +0 |
| `client/src/pages/KioskStudioPremium.tsx` | 8 | 8 | +0 |
| `client/src/pages/KioskStudioRefactored.tsx` | 10 | 8 | -2 |
| `client/src/pages/KioskStudioSimplified.test.tsx` | 8 | 8 | +0 |
| `client/src/pages/KioskStudioSimplified.tsx` | 10 | 8 | -2 |
| `server/kioskLocationManager.ts` | 5 | 8 | +3 |
| `client/src/components/AutomationTemplateLibrary.tsx` | 2 | 7 | +5 |
| `server/services/webhookService.ts` | 7 | 7 | +0 |
| `client/src/components/DeletionRequestsScreen.tsx` | 0 | 6 | +6 |
| `client/src/pages/StudentsRedesigned.tsx` | 6 | 6 | +0 |
| `server/seed.ts` | 6 | 6 | +0 |
| `client/src/components/KaiLeadCaptureLocation.tsx` | 5 | 5 | +0 |
| `client/src/components/KioskThumbnail.tsx` | 5 | 5 | +0 |
| `client/src/pages/AdminStaffPins.tsx` | 5 | 5 | +0 |
| `client/src/pages/KioskStudio.tsx` | 8 | 5 | -3 |
| `client/src/pages/SimpleDashboard.tsx` | 5 | 5 | +0 |
| `client/src/components/KioskBackgroundSettings.tsx` | 4 | 4 | +0 |
| `client/src/components/ManusSettingsModal.tsx` | 4 | 4 | +0 |
| `client/src/pages/StudentsDashboard.tsx` | 4 | 4 | +0 |
| `client/src/pages/StudentsNew.tsx` | 2 | 4 | +2 |
| `client/src/components/AddStudentWizard.tsx` | 2 | 3 | +1 |
| `client/src/components/DashboardLayout.tsx` | 3 | 3 | +0 |
| `client/src/components/ProtectedSetupRoute.tsx` | 3 | 3 | +0 |
| `client/src/components/SimpleLayout.tsx` | 3 | 3 | +0 |
| `client/src/components/ThemeTabPhase1.tsx` | 3 | 3 | +0 |
| `client/src/pages/KioskDashboard.tsx` | 2 | 3 | +1 |
| `client/src/pages/StudentsManagement.tsx` | 3 | 3 | +0 |
| `client/src/pages/StudentsSplitScreen.tsx` | 1 | 3 | +2 |
| `server/services/notifications.ts` | 3 | 3 | +0 |
| `server/services/reportTemplate.ts` | 3 | 3 | +0 |
| `client/src/components/KaiDashboard/DashboardLayout.tsx` | 2 | 2 | +0 |
| `client/src/components/KaiVersionChip.tsx` | 2 | 2 | +0 |
| `client/src/components/KanbanBoard.tsx` | 2 | 2 | +0 |
| `client/src/components/Map.tsx` | 2 | 2 | +0 |
| `client/src/components/StudentDeletionButton.tsx` | 1 | 2 | +1 |
| `client/src/components/setup-wizard/Step9PaymentProcessor.tsx` | 2 | 2 | +0 |
| `client/src/pages/KaiSetupMode.tsx` | 2 | 2 | +0 |
| `client/src/pages/KioskPreview.tsx` | 2 | 2 | +0 |
| `client/src/pages/KioskStudioBuilder.tsx` | 2 | 2 | +0 |
| `client/src/pages/LoginPage.tsx` | 2 | 2 | +0 |
| `client/src/pages/MerchandiseFulfillment.tsx` | 2 | 2 | +0 |
| `client/src/pages/MerchandiseManagement.tsx` | 2 | 2 | +0 |
| `client/src/pages/PaymentSuccess.tsx` | 2 | 2 | +0 |
| `server/webhooks/fillfaster.ts` | 2 | 2 | +0 |
| `client/src/components/AccountCommandPanel.test.tsx` | 1 | 1 | +0 |
| `client/src/components/ChatCustomization.tsx` | 1 | 1 | +0 |
| `client/src/components/CinematicEnvironmentSelector.tsx` | 1 | 1 | +0 |
| `client/src/components/KaiDashboard/DashboardWithCharts.tsx` | 1 | 1 | +0 |
| `client/src/components/KaiOnboardingOverlay.tsx` | 1 | 1 | +0 |
| `client/src/components/KioskBackground.tsx` | 1 | 1 | +0 |
| `client/src/components/LeadActivityTimeline.tsx` | 0 | 1 | +1 |
| `client/src/components/LowCreditBanner.tsx` | 1 | 1 | +0 |
| `client/src/components/PlasmaKai.tsx` | 1 | 1 | +0 |
| `client/src/components/ScheduleReviewScreen.tsx` | 1 | 1 | +0 |
| `client/src/components/SetupWizardModal.tsx` | 1 | 1 | +0 |
| `client/src/components/kiosk/KioskBuilderLayout.tsx` | 0 | 1 | +1 |
| `client/src/components/kiosk/KioskEditor.tsx` | 1 | 1 | +0 |
| `client/src/components/kiosk/KioskPreview.tsx` | 1 | 1 | +0 |
| `client/src/components/kiosk/KioskPreviewLive.tsx` | 1 | 1 | +0 |
| `client/src/components/modals/PlanAndBillingModal.tsx` | 1 | 1 | +0 |
| `client/src/hooks/useKioskSettings.ts` | 1 | 1 | +0 |
| `client/src/hooks/useSystemHealth.ts` | 1 | 1 | +0 |
| `client/src/hooks/useTemplateLibrary.ts` | 1 | 1 | +0 |
| `client/src/pages/ComponentShowcase.tsx` | 1 | 1 | +0 |
| `client/src/pages/KioskStudioPremium.test.tsx` | 1 | 1 | +0 |
| `client/src/pages/LeadSettings.tsx` | 1 | 1 | +0 |
| `client/src/pages/StudentsCommandCenter.tsx` | 1 | 1 | +0 |
| `client/src/pages/enrollment-steps/ReviewSubmitStep.tsx` | 1 | 1 | +0 |
| `client/src/utils/templateStorage.ts` | 1 | 1 | +0 |
| `server/scripts/seedEmailTemplates.ts` | 1 | 1 | +0 |
| `server/seedBeltProgress.ts` | 1 | 1 | +0 |
| `server/services/absenceReportWrapper.ts` | 1 | 1 | +0 |
| `server/services/installAutomationTemplate.ts` | 1 | 1 | +0 |

Only files with outstanding diagnostics are listed. Baseline counts for files with zero review diagnostics are omitted.
