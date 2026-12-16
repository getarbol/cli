// Generated from the pinned Arbol release by Cloudflare Forge. Do not edit.
export const resultSchemas: Record<string, object> = {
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
  "amate.concepts.list": {
    "$ref": "#/components/schemas/AmateConceptPage"
  },
  "amate.consultations.create": {
    "$ref": "#/components/schemas/AmateConsultation"
  },
  "amate.consultations.fill": {
    "$ref": "#/components/schemas/AmateConsultation"
  },
  "amate.consultations.get": {
    "$ref": "#/components/schemas/AmateConsultation"
  },
  "amate.consultations.list": {
    "$ref": "#/components/schemas/AmateConsultationPage"
  },
  "amate.consultations.rewrite": {
    "$ref": "#/components/schemas/AmateConsultation"
  },
  "amate.consultations.update": {
    "$ref": "#/components/schemas/AmateConsultation"
  },
  "amate.consultations.validate": {
    "$ref": "#/components/schemas/AmateConsultation"
  },
  "amate.organization.get": {
    "$ref": "#/components/schemas/AmateOrganizationContext"
  },
  "amate.organization.update": {
    "$ref": "#/components/schemas/AmateOrganizationContext"
  },
  "amate.patientAllergies.create": {
    "$ref": "#/components/schemas/AmatePatientAllergy"
  },
  "amate.patientConditions.create": {
    "$ref": "#/components/schemas/AmatePatientCondition"
  },
  "amate.patientMedications.create": {
    "$ref": "#/components/schemas/AmatePatientMedication"
  },
  "amate.patients.create": {
    "$ref": "#/components/schemas/AmatePatient"
  },
  "amate.patients.get": {
    "$ref": "#/components/schemas/AmatePatientRecord"
  },
  "amate.patients.list": {
    "$ref": "#/components/schemas/AmatePatientPage"
  },
  "amate.patients.update": {
    "$ref": "#/components/schemas/AmatePatient"
  },
  "amate.profile.get": {
    "$ref": "#/components/schemas/AmateProfile"
  },
  "amate.profile.update": {
    "$ref": "#/components/schemas/AmateProfile"
  },
  "amate.recordings.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "amate.recordings.get": {
    "$ref": "#/components/schemas/AmateRecordingDetail"
  },
  "amate.recordings.list": {
    "$ref": "#/components/schemas/AmateRecordingPage"
  },
  "amate.recordings.update": {
    "$ref": "#/components/schemas/AmateRecording"
  },
  "amate.sites.create": {
    "$ref": "#/components/schemas/AmateSite"
  },
  "amate.sites.list": {
    "$ref": "#/components/schemas/AmateSitePage"
  },
  "amate.sites.update": {
    "$ref": "#/components/schemas/AmateSite"
  },
  "amate.templates.create": {
    "$ref": "#/components/schemas/AmateTemplate"
  },
  "amate.templates.get": {
    "$ref": "#/components/schemas/AmateTemplate"
  },
  "amate.templates.list": {
    "$ref": "#/components/schemas/AmateTemplateList"
  },
  "amate.templates.update": {
    "$ref": "#/components/schemas/AmateTemplate"
  },
  "amate.templateVersions.list": {
    "$ref": "#/components/schemas/AmateTemplateVersionPage"
  },
  "amate.terminologies.list": {
    "$ref": "#/components/schemas/AmateTerminologyList"
  },
  "integrations.adres.affiliations.lookup": {
    "$ref": "#/components/schemas/AdresAffiliationLookup"
  },
  "integrations.adres.connections.create": {
    "$ref": "#/components/schemas/ConnectionInvitation"
  },
  "integrations.adres.connections.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "integrations.adres.connections.list": {
    "$ref": "#/components/schemas/NativeConnectionPage"
  },
  "integrations.famisanar.affiliations.lookup": {
    "$ref": "#/components/schemas/FamisanarLookupAffiliationResult"
  },
  "integrations.oficlinic.appointmentContacts.list": {
    "$ref": "#/components/schemas/OficlinicAppointmentContactPage"
  },
  "integrations.oficlinic.appointmentReport.get": {
    "$ref": "#/components/schemas/OficlinicAppointmentReport"
  },
  "integrations.oficlinic.appointments.cancel": {
    "$ref": "#/components/schemas/OficlinicAppointmentCancellation"
  },
  "integrations.oficlinic.appointments.create": {
    "$ref": "#/components/schemas/OficlinicAppointmentBooking"
  },
  "integrations.oficlinic.appointments.reschedule": {
    "$ref": "#/components/schemas/OficlinicAppointmentReschedule"
  },
  "integrations.oficlinic.bookingProfessionals.list": {
    "$ref": "#/components/schemas/OficlinicBookingProfessionalPage"
  },
  "integrations.oficlinic.bookingRooms.list": {
    "$ref": "#/components/schemas/OficlinicBookingRoomPage"
  },
  "integrations.oficlinic.bookingSlots.search": {
    "$ref": "#/components/schemas/OficlinicBookingSlotSearch"
  },
  "integrations.oficlinic.catalogs.list": {
    "$ref": "#/components/schemas/OficlinicCatalogPage"
  },
  "integrations.oficlinic.clinicalExports.list": {
    "$ref": "#/components/schemas/OficlinicClinicalExportPage"
  },
  "integrations.oficlinic.clinicalHistories.get": {
    "$ref": "#/components/schemas/OficlinicClinicalHistoryLookup"
  },
  "integrations.oficlinic.clinicalHistories.list": {
    "$ref": "#/components/schemas/OficlinicClinicalHistoryPage"
  },
  "integrations.oficlinic.clinicalHistories.lookup": {
    "$ref": "#/components/schemas/OficlinicClinicalHistoryLookup"
  },
  "integrations.oficlinic.dailyRoster.list": {
    "$ref": "#/components/schemas/OficlinicDailyRosterPage"
  },
  "integrations.oficlinic.patients.correct": {
    "$ref": "#/components/schemas/OficlinicPatientUpdate"
  },
  "integrations.oficlinic.patients.create": {
    "$ref": "#/components/schemas/OficlinicPatientRegistration"
  },
  "integrations.oficlinic.patients.list": {
    "$ref": "#/components/schemas/OficlinicDirectoryPatientPage"
  },
  "integrations.oficlinic.patients.lookup": {
    "$ref": "#/components/schemas/OficlinicLookupPatientResult"
  },
  "integrations.oficlinic.payers.get": {
    "$ref": "#/components/schemas/OficlinicPayerDetail"
  },
  "integrations.oficlinic.payers.list": {
    "$ref": "#/components/schemas/OficlinicPayerPage"
  },
  "integrations.oficlinic.professionals.list": {
    "$ref": "#/components/schemas/OficlinicProfessionalPage"
  },
  "integrations.oficlinic.services.search": {
    "$ref": "#/components/schemas/OficlinicServiceSearchPage"
  },
  "integrations.oficlinic.studies.list": {
    "$ref": "#/components/schemas/OficlinicStudyPage"
  },
  "integrations.pijaos-salud.affiliations.lookup": {
    "$ref": "#/components/schemas/PijaosSaludLookupAffiliationResult"
  },
  "integrations.policia-colombia.connections.create": {
    "$ref": "#/components/schemas/PoliciaColombiaConnectionInvitation"
  },
  "integrations.policia-colombia.connections.delete": {
    "$ref": "#/components/schemas/PoliciaColombiaDeletedObject"
  },
  "integrations.policia-colombia.connections.list": {
    "$ref": "#/components/schemas/PoliciaColombiaNativeConnectionPage"
  },
  "integrations.policia-colombia.judicialRecords.lookup": {
    "$ref": "#/components/schemas/PoliciaColombiaJudicialRecord",
    "description": "A matching source document does not authenticate the bearer. A judicial statement describes pending matters as of its observation time."
  },
  "integrations.salud-total.affiliations.lookup": {
    "$ref": "#/components/schemas/SaludTotalAffiliationLookup"
  },
  "integrations.salud-total.authorizations.list": {
    "$ref": "#/components/schemas/SaludTotalAuthorizationPage"
  },
  "integrations.salud-total.authorizations.lookup": {
    "$ref": "#/components/schemas/SaludTotalLookupAuthorizationsResult"
  },
  "integrations.salud-total.filings.lookup": {
    "$ref": "#/components/schemas/SaludTotalRecordAvailability"
  },
  "integrations.salud-total.invoices.lookup": {
    "$ref": "#/components/schemas/SaludTotalInvoiceLookupResult"
  },
  "integrations.salud-total.notices.count": {
    "$ref": "#/components/schemas/SaludTotalCountNoticesResult"
  },
  "integrations.sanitas.affiliations.lookup": {
    "$ref": "#/components/schemas/SanitasLookupAffiliationResult"
  },
  "integrations.sisben.classifications.lookup": {
    "$ref": "#/components/schemas/SisbenLookupClassificationResult"
  },
  "integrations.sisben.connections.create": {
    "$ref": "#/components/schemas/ConnectionInvitation"
  },
  "integrations.sisben.connections.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "integrations.sisben.connections.list": {
    "$ref": "#/components/schemas/NativeConnectionPage"
  },
  "integrations.sura.affiliations.lookup": {
    "$ref": "#/components/schemas/SuraLookupEligibilityResult"
  },
  "integrations.sura.authorizations.lookup": {
    "$ref": "#/components/schemas/SuraLookupAuthorizationResult"
  },
  "integrations.sura.connections.create": {
    "$ref": "#/components/schemas/ConnectionInvitation"
  },
  "integrations.sura.connections.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "integrations.sura.connections.list": {
    "$ref": "#/components/schemas/SuraNativeConnectionPage"
  },
  "integrations.sura.copays.lookup": {
    "$ref": "#/components/schemas/SuraLookupCopayHistoryResult"
  },
  "integrations.sura.operations.get": {
    "$ref": "#/components/schemas/SuraGetOperationResult"
  },
  "integrations.sura.patientAuthorizations.lookup": {
    "$ref": "#/components/schemas/SuraListAuthorizationsResult"
  },
  "integrations.visoft.appointmentReceipts.lookup": {
    "$ref": "#/components/schemas/VisoftAppointmentReceipt"
  },
  "integrations.visoft.appointments.cancel": {
    "$ref": "#/components/schemas/VisoftCancellation"
  },
  "integrations.visoft.appointments.create": {
    "$ref": "#/components/schemas/VisoftBooking"
  },
  "integrations.visoft.appointments.list": {
    "$ref": "#/components/schemas/VisoftAssignedAppointmentPage"
  },
  "integrations.visoft.availability.lookup": {
    "$ref": "#/components/schemas/VisoftAvailability"
  },
  "integrations.visoft.clinic.get": {
    "$ref": "#/components/schemas/VisoftClinic"
  },
  "integrations.visoft.clinics.list": {
    "$ref": "#/components/schemas/VisoftClinicPage"
  },
  "integrations.visoft.connections.create": {
    "$ref": "#/components/schemas/ConnectionInvitation"
  },
  "integrations.visoft.connections.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "integrations.visoft.connections.list": {
    "$ref": "#/components/schemas/VisoftNativeConnectionPage"
  },
  "integrations.visoft.contracts.list": {
    "$ref": "#/components/schemas/VisoftContractPage"
  },
  "integrations.visoft.keyGrants.create": {
    "$ref": "#/components/schemas/VisoftConnectionKeyGrant"
  },
  "integrations.visoft.keyGrants.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "integrations.visoft.keyGrants.list": {
    "$ref": "#/components/schemas/VisoftConnectionKeyGrantPage"
  },
  "integrations.visoft.patients.correct": {
    "$ref": "#/components/schemas/VisoftPatient"
  },
  "integrations.visoft.patients.create": {
    "$ref": "#/components/schemas/VisoftPatientRegistration"
  },
  "integrations.visoft.patients.lookup": {
    "$ref": "#/components/schemas/VisoftPatientLookup"
  },
  "integrations.visoft.professionals.list": {
    "$ref": "#/components/schemas/VisoftProfessionalPage"
  },
  "integrations.visoft.serviceCatalog.get": {
    "$ref": "#/components/schemas/VisoftServiceCatalog"
  },
  "integrations.visoft.services.list": {
    "$ref": "#/components/schemas/VisoftContractServicePage"
  },
  "manglar.codeMaps.create": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
  },
  "manglar.entityLinks.create": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
  },
  "manglar.fieldDefinitions.create": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
  },
  "manglar.inbox.create": {
    "$ref": "#/components/schemas/ManglarInboxReceipt"
  },
  "manglar.patientPayers.list": {
    "$ref": "#/components/schemas/ManglarPatientPayerPage"
  },
  "manglar.patientRecord.list": {
    "$ref": "#/components/schemas/ManglarRecordEntryPage"
  },
  "manglar.patients.get": {
    "$ref": "#/components/schemas/ManglarPatient"
  },
  "manglar.patients.lookup": {
    "$ref": "#/components/schemas/ManglarPatientMatch"
  },
  "manglar.patientSummaries.get": {
    "$ref": "#/components/schemas/ManglarPatientSummary"
  },
  "manglar.patientTimeline.list": {
    "$ref": "#/components/schemas/ManglarTimelineEntryPage"
  },
  "manglar.queries.callsByOutcome": {
    "$ref": "#/components/schemas/ManglarCallsByOutcome"
  },
  "manglar.queries.complete": {
    "$ref": "#/components/schemas/ManglarCompleteAnswerPage"
  },
  "manglar.queries.due": {
    "$ref": "#/components/schemas/ManglarDueAnswerPage"
  },
  "manglar.queries.open": {
    "$ref": "#/components/schemas/ManglarOpenAnswerPage"
  },
  "manglar.rips.create": {
    "$ref": "#/components/schemas/ManglarRipsReceipt"
  },
  "manglar.rips.export": {
    "$ref": "#/components/schemas/ManglarRipsExport"
  },
  "manglar.rules.create": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
  },
  "manglar.savedQueries.create": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
  },
  "manglar.savedQueries.list": {
    "$ref": "#/components/schemas/ManglarSavedQueryList"
  },
  "manglar.savedQueries.run": {
    "$ref": "#/components/schemas/ManglarSqlResult"
  },
  "manglar.sender.get": {
    "$ref": "#/components/schemas/ManglarGetSenderResult"
  },
  "manglar.sql.run": {
    "$ref": "#/components/schemas/ManglarSqlResult"
  },
  "manglar.valueSetCodes.create": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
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
  "raiz.campaigns.delete": {
    "$ref": "#/components/schemas/DeletedObject"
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
  "raiz.files.create": {
    "$ref": "#/components/schemas/RaizFileRecord"
  },
  "raiz.files.get": {
    "$ref": "#/components/schemas/RaizFileRecord"
  },
  "raiz.files.list": {
    "$ref": "#/components/schemas/RaizFileRecordPage"
  },
  "raiz.files.update": {
    "$ref": "#/components/schemas/RaizFileRecord"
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
  "raiz.mcpServers.create": {
    "$ref": "#/components/schemas/RaizMcpServer"
  },
  "raiz.mcpServers.get": {
    "$ref": "#/components/schemas/RaizMcpServer"
  },
  "raiz.mcpServers.list": {
    "$ref": "#/components/schemas/RaizMcpServerPage"
  },
  "raiz.mcpServers.update": {
    "$ref": "#/components/schemas/RaizMcpServer"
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
  "raiz.whatsappTestSessions.create": {
    "$ref": "#/components/schemas/RaizWhatsAppTestSession"
  },
  "raiz.whatsappTestSessions.get": {
    "$ref": "#/components/schemas/RaizWhatsAppTestSession"
  }
};
