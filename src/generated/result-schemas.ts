// Generated from the pinned Arbol release by Cloudflare Forge. Do not edit.
export const resultSchemas: Record<string, object> = {
  "account.apiKeys.create": {
    "$ref": "#/components/schemas/AccountIssuedApiKey"
  },
  "account.apiKeys.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "account.apiKeys.list": {
    "$ref": "#/components/schemas/AccountApiKeyPage"
  },
  "account.apiKeys.rotate": {
    "$ref": "#/components/schemas/AccountIssuedApiKey"
  },
  "account.billing.get": {
    "$ref": "#/components/schemas/AccountBilling"
  },
  "account.billing.update": {
    "$ref": "#/components/schemas/AccountBilling"
  },
  "account.billingPortalSessions.create": {
    "$ref": "#/components/schemas/AccountBillingPortalSession"
  },
  "account.colombianRecords.lookup": {
    "$ref": "#/components/schemas/AccountColombiaLookupPresentation"
  },
  "account.connections.list": {
    "$ref": "#/components/schemas/AccountConnectionPage"
  },
  "account.connections.refresh": {
    "$ref": "#/components/schemas/AccountRefreshConnectionResult"
  },
  "account.invitations.create": {
    "$ref": "#/components/schemas/AccountInvitation"
  },
  "account.invitations.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "account.invitations.list": {
    "$ref": "#/components/schemas/AccountInvitationPage"
  },
  "account.invoices.list": {
    "$ref": "#/components/schemas/AccountInvoicePage"
  },
  "account.members.create": {
    "$ref": "#/components/schemas/AccountMember"
  },
  "account.members.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "account.members.list": {
    "$ref": "#/components/schemas/AccountMemberPage"
  },
  "account.members.update": {
    "$ref": "#/components/schemas/AccountMember"
  },
  "account.myProducts.list": {
    "$ref": "#/components/schemas/AccountMyProductPage"
  },
  "account.organization.get": {
    "$ref": "#/components/schemas/AccountCurrentOrganization"
  },
  "account.organization.update": {
    "$ref": "#/components/schemas/AccountCurrentOrganization"
  },
  "account.organizationApps.list": {
    "$ref": "#/components/schemas/AccountOrganizationAppPage"
  },
  "account.organizations.list": {
    "$ref": "#/components/schemas/AccountOrganizationPage"
  },
  "account.paymentMethodSetups.create": {
    "$ref": "#/components/schemas/AccountPaymentMethodSetup"
  },
  "account.productMembers.list": {
    "$ref": "#/components/schemas/AccountProductMemberPage"
  },
  "account.products.list": {
    "$ref": "#/components/schemas/AccountOrganizationProductPage"
  },
  "account.products.update": {
    "$ref": "#/components/schemas/AccountUpdateProductResult"
  },
  "account.registryInstallations.update": {
    "$ref": "#/components/schemas/AccountRegistryInstallation"
  },
  "account.roles.list": {
    "$ref": "#/components/schemas/AccountProductRoleCatalogPage"
  },
  "account.servers.create": {
    "$ref": "#/components/schemas/AccountConnection",
    "description": "One connection of an integration: what it is, its state and the tools it offers."
  },
  "account.servers.discover": {
    "$ref": "#/components/schemas/AccountServerDiscovery",
    "description": "An organization's own server as Account read it, before it is registered."
  },
  "account.usageSummary.get": {
    "$ref": "#/components/schemas/AccountUsageSummary"
  },
  "account.walletTopUps.create": {
    "$ref": "#/components/schemas/AccountWalletTopUp"
  },
  "account.walletTransactions.list": {
    "$ref": "#/components/schemas/AccountWalletTransactionPage"
  },
  "adres.affiliations.lookup": {
    "$ref": "#/components/schemas/AdresAffiliationPresentation"
  },
  "agenda.appointments.changeStatus": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.appointments.create": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.appointments.get": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.appointments.list": {
    "$ref": "#/components/schemas/AgendaAppointmentPage"
  },
  "agenda.appointments.reschedule": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.appointments.search": {
    "$ref": "#/components/schemas/AgendaAppointmentPage"
  },
  "agenda.availability.list": {
    "$ref": "#/components/schemas/AgendaSlotPage"
  },
  "agenda.bookingLocations.list": {
    "$ref": "#/components/schemas/AgendaLocationPage"
  },
  "agenda.bookingOfferings.list": {
    "$ref": "#/components/schemas/AgendaBookableOfferingPage"
  },
  "agenda.bookingRequirements.get": {
    "$ref": "#/components/schemas/AgendaGetAgentBookingRequirementsResult"
  },
  "agenda.bookings.cancel": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.bookings.create": {
    "$ref": "#/components/schemas/AgendaBooking"
  },
  "agenda.bookings.get": {
    "$ref": "#/components/schemas/AgendaBooking"
  },
  "agenda.bookings.lookup": {
    "$ref": "#/components/schemas/AgendaListAgentPatientAppointmentsResult"
  },
  "agenda.bookings.reschedule": {
    "$ref": "#/components/schemas/AgendaBooking"
  },
  "agenda.bookingSlots.list": {
    "$ref": "#/components/schemas/AgendaSlotPage"
  },
  "agenda.firstAvailability.get": {
    "$ref": "#/components/schemas/AgendaFirstAvailability"
  },
  "agenda.locations.list": {
    "$ref": "#/components/schemas/AgendaLocationPage"
  },
  "agenda.nearestBookingSlots.list": {
    "$ref": "#/components/schemas/AgendaNearestSlotPage"
  },
  "agenda.offerings.create": {
    "$ref": "#/components/schemas/AgendaOffering"
  },
  "agenda.offerings.list": {
    "$ref": "#/components/schemas/AgendaOfferingPage"
  },
  "agenda.offerings.update": {
    "$ref": "#/components/schemas/AgendaOffering"
  },
  "agenda.resources.create": {
    "$ref": "#/components/schemas/AgendaResource"
  },
  "agenda.resources.list": {
    "$ref": "#/components/schemas/AgendaResourcePage"
  },
  "agenda.resources.update": {
    "$ref": "#/components/schemas/AgendaResource"
  },
  "agenda.resourceSchedules.update": {
    "$ref": "#/components/schemas/AgendaReplaceScheduleRulesResult"
  },
  "agenda.scheduleRules.create": {
    "$ref": "#/components/schemas/AgendaCreateScheduleRuleResult"
  },
  "agenda.scheduleRules.list": {
    "$ref": "#/components/schemas/AgendaScheduleRulePage"
  },
  "agenda.scheduleRules.update": {
    "$ref": "#/components/schemas/AgendaUpdateScheduleRuleResult"
  },
  "agenda.services.create": {
    "$ref": "#/components/schemas/AgendaService"
  },
  "agenda.services.list": {
    "$ref": "#/components/schemas/AgendaServicePage"
  },
  "agenda.services.update": {
    "$ref": "#/components/schemas/AgendaService"
  },
  "agenda.waitlist.create": {
    "$ref": "#/components/schemas/AgendaWaitlistEntry"
  },
  "agenda.waitlist.join": {
    "$ref": "#/components/schemas/AgendaWaitlistEntry"
  },
  "agenda.waitlist.list": {
    "$ref": "#/components/schemas/AgendaWaitlistEntryPage"
  },
  "agenda.waitlist.update": {
    "$ref": "#/components/schemas/AgendaWaitlistEntry"
  },
  "axxa.authorizations.lookup": {
    "$ref": "#/components/schemas/AxxaLookupAuthorizationsResult"
  },
  "axxa.connections.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "axxa.connections.get": {
    "$ref": "#/components/schemas/Connection"
  },
  "axxa.connections.list": {
    "$ref": "#/components/schemas/ConnectionPage"
  },
  "axxa.connections.verify": {
    "$ref": "#/components/schemas/VerifyConnectionResult"
  },
  "axxa.coverage.lookup": {
    "$ref": "#/components/schemas/AxxaLookupCoverageResult"
  },
  "axxa.eligibility.lookup": {
    "$ref": "#/components/schemas/AxxaLookupEligibilityResult"
  },
  "axxa.provider.get": {
    "$ref": "#/components/schemas/AxxaGetProviderResult"
  },
  "comfachoco.affiliations.lookup": {
    "$ref": "#/components/schemas/ComfachocoLookupAffiliationResult"
  },
  "comfachoco.connections.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "comfachoco.connections.get": {
    "$ref": "#/components/schemas/ComfachocoComfachocoConnection"
  },
  "comfachoco.connections.verify": {
    "$ref": "#/components/schemas/ComfachocoVerifyConnectionResult"
  },
  "famisanar.affiliations.lookup": {
    "$ref": "#/components/schemas/FamisanarLookupAffiliationResult"
  },
  "famisanar.connections.get": {
    "$ref": "#/components/schemas/FamisanarGetConnectionResult"
  },
  "gmedic.agendas.list": {
    "$ref": "#/components/schemas/GmedicAgendasPage"
  },
  "gmedic.agendaServices.list": {
    "$ref": "#/components/schemas/GmedicAgendaServicesPage"
  },
  "gmedic.appointments.create": {
    "$ref": "#/components/schemas/GmedicCreateAppointmentResult"
  },
  "gmedic.appointments.list": {
    "$ref": "#/components/schemas/GmedicAppointmentsPage"
  },
  "gmedic.appointments.update": {
    "$ref": "#/components/schemas/GmedicUpdateAppointmentResult"
  },
  "gmedic.availability.list": {
    "$ref": "#/components/schemas/GmedicAvailabilityPage"
  },
  "gmedic.availableDays.list": {
    "$ref": "#/components/schemas/GmedicAvailableDaysPage"
  },
  "gmedic.branchOffices.list": {
    "$ref": "#/components/schemas/GmedicBranchOfficesPage"
  },
  "gmedic.connections.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "gmedic.connections.get": {
    "$ref": "#/components/schemas/Connection"
  },
  "gmedic.connections.list": {
    "$ref": "#/components/schemas/ConnectionPage"
  },
  "gmedic.connections.verify": {
    "$ref": "#/components/schemas/VerifyConnectionResult"
  },
  "gmedic.dictionaryEntries.list": {
    "$ref": "#/components/schemas/GmedicDictionaryEntrysPage"
  },
  "gmedic.healthPartners.list": {
    "$ref": "#/components/schemas/GmedicHealthPartnersPage"
  },
  "gmedic.healthPromotionEntities.list": {
    "$ref": "#/components/schemas/GmedicHealthPromotionEntitysPage"
  },
  "gmedic.laboralRiskManagers.list": {
    "$ref": "#/components/schemas/GmedicLaboralRiskManagersPage"
  },
  "gmedic.occupations.list": {
    "$ref": "#/components/schemas/GmedicOccupationsPage"
  },
  "gmedic.patientNotes.create": {
    "$ref": "#/components/schemas/GmedicCreatePatientNoteResult"
  },
  "gmedic.patientNotes.list": {
    "$ref": "#/components/schemas/GmedicPatientNotesPage"
  },
  "gmedic.patientNotes.update": {
    "$ref": "#/components/schemas/GmedicUpdatePatientNoteResult"
  },
  "gmedic.patients.create": {
    "$ref": "#/components/schemas/GmedicCreatePatientResult"
  },
  "gmedic.patients.list": {
    "$ref": "#/components/schemas/GmedicPatientsPage"
  },
  "gmedic.patients.lookup": {
    "$ref": "#/components/schemas/GmedicPatientMatchesPage"
  },
  "gmedic.patients.update": {
    "$ref": "#/components/schemas/GmedicUpdatePatientResult"
  },
  "gmedic.services.list": {
    "$ref": "#/components/schemas/GmedicServicesPage"
  },
  "gmedic.sessionPackages.create": {
    "$ref": "#/components/schemas/GmedicCreateSessionPackageResult"
  },
  "gmedic.sessionPackages.list": {
    "$ref": "#/components/schemas/GmedicSessionPackagesPage"
  },
  "insights.reports.get": {
    "$ref": "#/components/schemas/InsightsGetReportResult"
  },
  "insights.reports.list": {
    "$ref": "#/components/schemas/InsightsReportPage"
  },
  "nueva-eps.affiliations.lookup": {
    "$ref": "#/components/schemas/NuevaEpsLookupAffiliationResult"
  },
  "nueva-eps.connections.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "nueva-eps.connections.get": {
    "$ref": "#/components/schemas/Connection"
  },
  "nueva-eps.connections.list": {
    "$ref": "#/components/schemas/ConnectionPage"
  },
  "nueva-eps.connections.verify": {
    "$ref": "#/components/schemas/VerifyConnectionResult"
  },
  "nueva-eps.ingestionErrorReports.get": {
    "$ref": "#/components/schemas/NuevaEpsIngestionErrorReport"
  },
  "nueva-eps.ingestions.get": {
    "$ref": "#/components/schemas/NuevaEpsIngestion"
  },
  "nueva-eps.ingestions.list": {
    "$ref": "#/components/schemas/NuevaEpsIngestionPage"
  },
  "nueva-eps.precursoras.get": {
    "$ref": "#/components/schemas/NuevaEpsPrecursorasCatalog"
  },
  "oficlinic.affiliateTypes.list": {
    "$ref": "#/components/schemas/OficlinicListAffiliateTypesResult"
  },
  "oficlinic.appointmentContacts.list": {
    "$ref": "#/components/schemas/OficlinicAppointmentContactPage"
  },
  "oficlinic.appointmentReport.get": {
    "$ref": "#/components/schemas/OficlinicAppointmentReport"
  },
  "oficlinic.appointments.cancel": {
    "$ref": "#/components/schemas/OficlinicCancelAppointmentResult"
  },
  "oficlinic.appointments.create": {
    "$ref": "#/components/schemas/OficlinicCreateAppointmentResult"
  },
  "oficlinic.appointments.lookup": {
    "$ref": "#/components/schemas/OficlinicLookupAppointmentsResult"
  },
  "oficlinic.appointments.reschedule": {
    "$ref": "#/components/schemas/OficlinicRescheduleAppointmentResult"
  },
  "oficlinic.bookingDays.list": {
    "$ref": "#/components/schemas/OficlinicListBookingDaysResult"
  },
  "oficlinic.bookingProfessionals.list": {
    "$ref": "#/components/schemas/OficlinicListBookingProfessionalsResult"
  },
  "oficlinic.bookingRooms.list": {
    "$ref": "#/components/schemas/OficlinicListBookingRoomsResult"
  },
  "oficlinic.bookingSlots.list": {
    "$ref": "#/components/schemas/OficlinicListBookingSlotsResult"
  },
  "oficlinic.bookingSlots.search": {
    "$ref": "#/components/schemas/OficlinicSearchBookingSlotsResult"
  },
  "oficlinic.cancellationReasons.list": {
    "$ref": "#/components/schemas/OficlinicListCancellationReasonsResult"
  },
  "oficlinic.connections.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "oficlinic.connections.get": {
    "$ref": "#/components/schemas/OficlinicConnectionView"
  },
  "oficlinic.consentForms.list": {
    "$ref": "#/components/schemas/OficlinicConsentFormPage"
  },
  "oficlinic.dailyRoster.list": {
    "$ref": "#/components/schemas/OficlinicDailyRosterPage"
  },
  "oficlinic.patientRegistrationOptions.list": {
    "$ref": "#/components/schemas/OficlinicListPatientRegistrationOptionsResult"
  },
  "oficlinic.patients.create": {
    "$ref": "#/components/schemas/OficlinicCreatePatientResult"
  },
  "oficlinic.patients.lookup": {
    "$ref": "#/components/schemas/OficlinicLookupPatientResult"
  },
  "oficlinic.patients.update": {
    "$ref": "#/components/schemas/OficlinicUpdatePatientResult"
  },
  "oficlinic.payerContracts.list": {
    "$ref": "#/components/schemas/OficlinicListPayerContractsResult"
  },
  "oficlinic.payerPlans.list": {
    "$ref": "#/components/schemas/OficlinicListPayerPlansResult"
  },
  "oficlinic.payers.list": {
    "$ref": "#/components/schemas/OficlinicListPayersResult"
  },
  "oficlinic.payerSubplans.list": {
    "$ref": "#/components/schemas/OficlinicListPayerSubplansResult"
  },
  "oficlinic.professionals.list": {
    "$ref": "#/components/schemas/OficlinicListProfessionalsResult"
  },
  "oficlinic.programs.list": {
    "$ref": "#/components/schemas/OficlinicListProgramsResult"
  },
  "oficlinic.regimes.list": {
    "$ref": "#/components/schemas/OficlinicListRegimesResult"
  },
  "oficlinic.relationships.list": {
    "$ref": "#/components/schemas/OficlinicListRelationshipsResult"
  },
  "oficlinic.reportCatalog.list": {
    "$ref": "#/components/schemas/OficlinicReportCatalogPage"
  },
  "oficlinic.salaryRanges.list": {
    "$ref": "#/components/schemas/OficlinicListSalaryRangesResult"
  },
  "oficlinic.serviceCatalog.get": {
    "$ref": "#/components/schemas/OficlinicGetServiceCatalogResult"
  },
  "oficlinic.serviceCatalog.sync": {
    "$ref": "#/components/schemas/OficlinicServiceCatalog"
  },
  "oficlinic.services.list": {
    "$ref": "#/components/schemas/OficlinicListServicesResult"
  },
  "oficlinic.services.search": {
    "$ref": "#/components/schemas/OficlinicSearchServicesResult"
  },
  "pijaos-salud.affiliations.lookup": {
    "$ref": "#/components/schemas/PijaosSaludLookupAffiliationResult"
  },
  "policia-colombia.judicialRecords.lookup": {
    "$ref": "#/components/schemas/PoliciaColombiaJudicialRecordPresentation"
  },
  "raiz.agents.create": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.agents.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "raiz.agents.get": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.agents.list": {
    "$ref": "#/components/schemas/RaizAgentPage"
  },
  "raiz.agents.update": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.bulletins.create": {
    "$ref": "#/components/schemas/RaizBulletin"
  },
  "raiz.bulletins.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "raiz.bulletins.get": {
    "$ref": "#/components/schemas/RaizBulletin"
  },
  "raiz.bulletins.list": {
    "$ref": "#/components/schemas/RaizBulletinPage"
  },
  "raiz.bulletins.update": {
    "$ref": "#/components/schemas/RaizBulletin"
  },
  "raiz.campaigns.create": {
    "$ref": "#/components/schemas/RaizCampaign"
  },
  "raiz.campaigns.get": {
    "$ref": "#/components/schemas/RaizCampaign"
  },
  "raiz.campaigns.list": {
    "$ref": "#/components/schemas/RaizCampaignPage"
  },
  "raiz.campaigns.start": {
    "$ref": "#/components/schemas/RaizCampaign"
  },
  "raiz.campaigns.update": {
    "$ref": "#/components/schemas/RaizCampaign"
  },
  "raiz.changes.list": {
    "$ref": "#/components/schemas/RaizChangePage"
  },
  "raiz.channels.create": {
    "$ref": "#/components/schemas/RaizChannel"
  },
  "raiz.channels.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "raiz.channels.get": {
    "$ref": "#/components/schemas/RaizChannel"
  },
  "raiz.channels.list": {
    "$ref": "#/components/schemas/RaizChannelPage"
  },
  "raiz.channels.renewSetup": {
    "$ref": "#/components/schemas/RaizChannel"
  },
  "raiz.channels.update": {
    "$ref": "#/components/schemas/RaizChannel"
  },
  "raiz.channels.verify": {
    "$ref": "#/components/schemas/RaizChannel"
  },
  "raiz.connections.list": {
    "$ref": "#/components/schemas/RaizConnectionPage"
  },
  "raiz.contacts.count": {
    "$ref": "#/components/schemas/RaizCount"
  },
  "raiz.contacts.create": {
    "$ref": "#/components/schemas/RaizContact"
  },
  "raiz.contacts.get": {
    "$ref": "#/components/schemas/RaizContact"
  },
  "raiz.contacts.import": {
    "$ref": "#/components/schemas/RaizTask"
  },
  "raiz.contacts.list": {
    "$ref": "#/components/schemas/RaizContactPage"
  },
  "raiz.contacts.update": {
    "$ref": "#/components/schemas/RaizContact"
  },
  "raiz.conversations.continue": {
    "$ref": "#/components/schemas/RaizConversation"
  },
  "raiz.conversations.count": {
    "$ref": "#/components/schemas/RaizConversationCount"
  },
  "raiz.conversations.create": {
    "$ref": "#/components/schemas/RaizConversation"
  },
  "raiz.conversations.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "raiz.conversations.get": {
    "$ref": "#/components/schemas/RaizConversation"
  },
  "raiz.conversations.list": {
    "$ref": "#/components/schemas/RaizConversationPage"
  },
  "raiz.conversations.send": {
    "$ref": "#/components/schemas/RaizMessage"
  },
  "raiz.conversations.update": {
    "$ref": "#/components/schemas/RaizConversation"
  },
  "raiz.definitions.create": {
    "$ref": "#/components/schemas/RaizDefinition"
  },
  "raiz.definitions.get": {
    "$ref": "#/components/schemas/RaizDefinition"
  },
  "raiz.definitions.list": {
    "$ref": "#/components/schemas/RaizDefinitionPage"
  },
  "raiz.definitions.update": {
    "$ref": "#/components/schemas/RaizDefinition"
  },
  "raiz.evalCases.create": {
    "$ref": "#/components/schemas/RaizEvalCase"
  },
  "raiz.evalCases.list": {
    "$ref": "#/components/schemas/RaizEvalCasePage"
  },
  "raiz.evalCases.update": {
    "$ref": "#/components/schemas/RaizEvalCase"
  },
  "raiz.evalRuns.create": {
    "$ref": "#/components/schemas/RaizEvalRun"
  },
  "raiz.evalRuns.get": {
    "$ref": "#/components/schemas/RaizEvalRun"
  },
  "raiz.facts.create": {
    "$ref": "#/components/schemas/RaizFact"
  },
  "raiz.facts.update": {
    "$ref": "#/components/schemas/RaizFact"
  },
  "raiz.knowledge.create": {
    "$ref": "#/components/schemas/RaizKnowledgeDocument"
  },
  "raiz.knowledge.get": {
    "$ref": "#/components/schemas/RaizKnowledgeDocument"
  },
  "raiz.knowledge.list": {
    "$ref": "#/components/schemas/RaizKnowledgeDocumentPage"
  },
  "raiz.knowledge.search": {
    "$ref": "#/components/schemas/RaizKnowledgePassagePage"
  },
  "raiz.knowledge.update": {
    "$ref": "#/components/schemas/RaizKnowledgeDocument"
  },
  "raiz.models.list": {
    "$ref": "#/components/schemas/RaizReplyModelPage"
  },
  "raiz.organization.get": {
    "$ref": "#/components/schemas/RaizOrganization"
  },
  "raiz.organization.sendDailyReport": {
    "$ref": "#/components/schemas/RaizSendDailyReportResult"
  },
  "raiz.organization.update": {
    "$ref": "#/components/schemas/RaizOrganization"
  },
  "raiz.profiles.create": {
    "$ref": "#/components/schemas/RaizProfile"
  },
  "raiz.profiles.get": {
    "$ref": "#/components/schemas/RaizProfile"
  },
  "raiz.profiles.list": {
    "$ref": "#/components/schemas/RaizProfilePage"
  },
  "raiz.profiles.update": {
    "$ref": "#/components/schemas/RaizProfile"
  },
  "raiz.reports.get": {
    "$ref": "#/components/schemas/RaizReport"
  },
  "raiz.suppressions.create": {
    "$ref": "#/components/schemas/RaizSuppression"
  },
  "raiz.suppressions.list": {
    "$ref": "#/components/schemas/RaizSuppressionPage"
  },
  "raiz.tasks.cancel": {
    "$ref": "#/components/schemas/RaizTask"
  },
  "raiz.tasks.get": {
    "$ref": "#/components/schemas/RaizTask"
  },
  "raiz.tasks.list": {
    "$ref": "#/components/schemas/RaizTaskPage"
  },
  "raiz.tasks.retry": {
    "$ref": "#/components/schemas/RaizTask"
  },
  "raiz.templates.create": {
    "$ref": "#/components/schemas/RaizTemplate"
  },
  "raiz.templates.list": {
    "$ref": "#/components/schemas/RaizTemplatePage"
  },
  "raiz.voices.list": {
    "$ref": "#/components/schemas/RaizVoicePage"
  },
  "salud-total.affiliations.lookup": {
    "$ref": "#/components/schemas/SaludTotalAffiliationLookup"
  },
  "salud-total.authorizations.list": {
    "$ref": "#/components/schemas/SaludTotalAuthorizationPage"
  },
  "salud-total.authorizations.lookup": {
    "$ref": "#/components/schemas/SaludTotalLookupAuthorizationsResult"
  },
  "salud-total.filings.lookup": {
    "$ref": "#/components/schemas/SaludTotalRecordAvailability"
  },
  "salud-total.invoices.lookup": {
    "$ref": "#/components/schemas/SaludTotalInvoiceLookupResult"
  },
  "salud-total.notices.count": {
    "$ref": "#/components/schemas/SaludTotalCountNoticesResult"
  },
  "sanitas.affiliations.lookup": {
    "$ref": "#/components/schemas/SanitasLookupAffiliationResult"
  },
  "sanitas.connections.get": {
    "$ref": "#/components/schemas/SanitasSanitasConnection"
  },
  "sisben.classifications.lookup": {
    "$ref": "#/components/schemas/SisbenClassificationPresentation"
  },
  "sura.affiliations.lookup": {
    "$ref": "#/components/schemas/SuraLookupEligibilityResult"
  },
  "sura.appointments.cancel": {
    "$ref": "#/components/schemas/SuraCancelAppointmentResult"
  },
  "sura.appointments.create": {
    "$ref": "#/components/schemas/SuraBookAppointmentResult"
  },
  "sura.appointments.lookup": {
    "$ref": "#/components/schemas/SuraListAppointmentsResult"
  },
  "sura.authorizations.lookup": {
    "$ref": "#/components/schemas/SuraLookupAuthorizationResult"
  },
  "sura.availability.lookup": {
    "$ref": "#/components/schemas/SuraFindAvailabilityResult"
  },
  "sura.bookingOptions.lookup": {
    "$ref": "#/components/schemas/SuraPrepareAppointmentResult"
  },
  "sura.connections.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "sura.connections.get": {
    "$ref": "#/components/schemas/SuraConnection",
    "description": "One of the organization's SURA connections. Never a credential."
  },
  "sura.connections.list": {
    "$ref": "#/components/schemas/SuraConnectionPage"
  },
  "sura.connections.verify": {
    "$ref": "#/components/schemas/SuraVerifyConnectionResult"
  },
  "sura.copays.lookup": {
    "$ref": "#/components/schemas/SuraLookupCopayHistoryResult"
  },
  "sura.operations.get": {
    "$ref": "#/components/schemas/SuraGetOperationResult"
  },
  "sura.operationTasks.cancel": {
    "$ref": "#/components/schemas/SuraOperationTask",
    "description": "A call that goes on after it was answered."
  },
  "sura.operationTasks.get": {
    "$ref": "#/components/schemas/SuraOperationTask",
    "description": "A call that goes on after it was answered."
  },
  "sura.patients.lookup": {
    "$ref": "#/components/schemas/SuraLookupPatientResult"
  },
  "sura.professionals.list": {
    "$ref": "#/components/schemas/SuraProfessionalPage"
  },
  "sura.schedules.lookup": {
    "$ref": "#/components/schemas/SuraLookupScheduleResult"
  },
  "sura.services.list": {
    "$ref": "#/components/schemas/SuraServicePage"
  },
  "visoft.appointmentReceipts.lookup": {
    "$ref": "#/components/schemas/VisoftAppointmentReceipt"
  },
  "visoft.appointments.cancel": {
    "$ref": "#/components/schemas/VisoftCancellation"
  },
  "visoft.appointments.create": {
    "$ref": "#/components/schemas/VisoftBooking"
  },
  "visoft.appointments.list": {
    "$ref": "#/components/schemas/VisoftAssignedAppointmentPage"
  },
  "visoft.availability.lookup": {
    "$ref": "#/components/schemas/VisoftAvailability"
  },
  "visoft.clinic.get": {
    "$ref": "#/components/schemas/VisoftClinic"
  },
  "visoft.clinics.list": {
    "$ref": "#/components/schemas/VisoftClinicPage"
  },
  "visoft.connections.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "visoft.connections.get": {
    "$ref": "#/components/schemas/VisoftConnection",
    "description": "One of the organization's Visoft connections. Never a credential."
  },
  "visoft.connections.list": {
    "$ref": "#/components/schemas/VisoftConnectionPage"
  },
  "visoft.connections.verify": {
    "$ref": "#/components/schemas/VisoftVerifyConnectionResult"
  },
  "visoft.contracts.list": {
    "$ref": "#/components/schemas/VisoftContractPage"
  },
  "visoft.patientNameEncodings.lookup": {
    "$ref": "#/components/schemas/VisoftPatientNameEncodingAudit"
  },
  "visoft.patients.correct": {
    "$ref": "#/components/schemas/VisoftPatient"
  },
  "visoft.patients.create": {
    "$ref": "#/components/schemas/VisoftPatientRegistration"
  },
  "visoft.patients.lookup": {
    "$ref": "#/components/schemas/VisoftPatientLookup"
  },
  "visoft.professionals.list": {
    "$ref": "#/components/schemas/VisoftProfessionalPage"
  },
  "visoft.serviceCatalogs.get": {
    "$ref": "#/components/schemas/VisoftServiceCatalog"
  },
  "visoft.services.list": {
    "$ref": "#/components/schemas/VisoftContractServicePage"
  }
};
