// Generated from the pinned Arbol release by Cloudflare Forge. Do not edit.
export const resultSchemas: Record<string, object> = {
  "agenda.addAgentWaitlistEntry": {
    "$ref": "#/components/schemas/AgendaWaitlistEntry"
  },
  "agenda.bookAgentAppointment": {
    "$ref": "#/components/schemas/AgendaBooking"
  },
  "agenda.cancelAgentAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.createAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.createOffering": {
    "$ref": "#/components/schemas/AgendaOffering"
  },
  "agenda.createResource": {
    "$ref": "#/components/schemas/AgendaResource"
  },
  "agenda.createScheduleRule": {
    "$ref": "#/components/schemas/AgendaCreateScheduleRuleResult"
  },
  "agenda.createService": {
    "$ref": "#/components/schemas/AgendaService"
  },
  "agenda.createWaitlistEntry": {
    "$ref": "#/components/schemas/AgendaWaitlistEntry"
  },
  "agenda.findBookableSlots": {
    "$ref": "#/components/schemas/AgendaSlotPage"
  },
  "agenda.findNearestBookableSlots": {
    "$ref": "#/components/schemas/AgendaNearestSlotPage"
  },
  "agenda.getAgentAppointment": {
    "$ref": "#/components/schemas/AgendaBooking"
  },
  "agenda.getAgentBookingRequirements": {
    "$ref": "#/components/schemas/AgendaGetAgentBookingRequirementsResult"
  },
  "agenda.getAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.getAvailability": {
    "$ref": "#/components/schemas/AgendaSlotPage"
  },
  "agenda.getFirstAvailable": {
    "$ref": "#/components/schemas/AgendaFirstAvailability"
  },
  "agenda.listAgentLocations": {
    "$ref": "#/components/schemas/AgendaLocationPage"
  },
  "agenda.listAgentPatientAppointments": {
    "$ref": "#/components/schemas/AgendaListAgentPatientAppointmentsResult"
  },
  "agenda.listAppointments": {
    "$ref": "#/components/schemas/AgendaAppointmentPage"
  },
  "agenda.listLocations": {
    "$ref": "#/components/schemas/AgendaLocationPage"
  },
  "agenda.listOfferings": {
    "$ref": "#/components/schemas/AgendaOfferingPage"
  },
  "agenda.listResources": {
    "$ref": "#/components/schemas/AgendaResourcePage"
  },
  "agenda.listScheduleRules": {
    "$ref": "#/components/schemas/AgendaScheduleRulePage"
  },
  "agenda.listServices": {
    "$ref": "#/components/schemas/AgendaServicePage"
  },
  "agenda.listWaitlist": {
    "$ref": "#/components/schemas/AgendaWaitlistEntryPage"
  },
  "agenda.replaceScheduleRules": {
    "$ref": "#/components/schemas/AgendaReplaceScheduleRulesResult"
  },
  "agenda.rescheduleAgentAppointment": {
    "$ref": "#/components/schemas/AgendaBooking"
  },
  "agenda.rescheduleAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.searchAppointments": {
    "$ref": "#/components/schemas/AgendaAppointmentPage"
  },
  "agenda.searchBookableOfferings": {
    "$ref": "#/components/schemas/AgendaBookableOfferingPage"
  },
  "agenda.updateAppointmentStatus": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.updateOffering": {
    "$ref": "#/components/schemas/AgendaOffering"
  },
  "agenda.updateResource": {
    "$ref": "#/components/schemas/AgendaResource"
  },
  "agenda.updateScheduleRule": {
    "$ref": "#/components/schemas/AgendaUpdateScheduleRuleResult"
  },
  "agenda.updateService": {
    "$ref": "#/components/schemas/AgendaService"
  },
  "agenda.updateWaitlistEntry": {
    "$ref": "#/components/schemas/AgendaWaitlistEntry"
  },
  "amate.connectRecording": {
    "$ref": "#/components/schemas/AmateRecordingStream"
  },
  "amate.createConsultation": {
    "$ref": "#/components/schemas/AmateConsultation"
  },
  "amate.createPatient": {
    "$ref": "#/components/schemas/AmatePatient"
  },
  "amate.createPatientAllergy": {
    "$ref": "#/components/schemas/AmatePatientAllergy"
  },
  "amate.createPatientCondition": {
    "$ref": "#/components/schemas/AmatePatientCondition"
  },
  "amate.createPatientMedication": {
    "$ref": "#/components/schemas/AmatePatientMedication"
  },
  "amate.createPatientScan": {
    "$ref": "#/components/schemas/AmatePatientReading"
  },
  "amate.createRecording": {
    "$ref": "#/components/schemas/AmateRecording"
  },
  "amate.createSite": {
    "$ref": "#/components/schemas/AmateSite"
  },
  "amate.createTemplate": {
    "$ref": "#/components/schemas/AmateTemplate"
  },
  "amate.deleteRecording": {
    "$ref": "#/components/schemas/AmateDeletedObject"
  },
  "amate.draftConsultation": {
    "$ref": "#/components/schemas/AmateDraftConsultationResult"
  },
  "amate.fillConsultation": {
    "$ref": "#/components/schemas/AmateConsultation"
  },
  "amate.finishRecording": {
    "$ref": "#/components/schemas/AmateRecording"
  },
  "amate.getConsultation": {
    "$ref": "#/components/schemas/AmateConsultation"
  },
  "amate.getOrganization": {
    "$ref": "#/components/schemas/AmateOrganizationContext"
  },
  "amate.getPatient": {
    "$ref": "#/components/schemas/AmatePatientRecord"
  },
  "amate.getProfile": {
    "$ref": "#/components/schemas/AmateProfile"
  },
  "amate.getRecording": {
    "$ref": "#/components/schemas/AmateRecordingDetail"
  },
  "amate.getTemplate": {
    "$ref": "#/components/schemas/AmateTemplate"
  },
  "amate.listConcepts": {
    "$ref": "#/components/schemas/AmateConceptPage"
  },
  "amate.listConsultations": {
    "$ref": "#/components/schemas/AmateConsultationPage"
  },
  "amate.listMemberRoles": {
    "$ref": "#/components/schemas/AmateMemberRoleList"
  },
  "amate.listPatients": {
    "$ref": "#/components/schemas/AmatePatientPage"
  },
  "amate.listRecordings": {
    "$ref": "#/components/schemas/AmateRecordingPage"
  },
  "amate.listRoles": {
    "$ref": "#/components/schemas/AmatePracticeRoles"
  },
  "amate.listSites": {
    "$ref": "#/components/schemas/AmateSitePage"
  },
  "amate.listTemplates": {
    "$ref": "#/components/schemas/AmateTemplateList"
  },
  "amate.listTemplateVersions": {
    "$ref": "#/components/schemas/AmateTemplateVersionPage"
  },
  "amate.listTerminologies": {
    "$ref": "#/components/schemas/AmateTerminologyList"
  },
  "amate.placeConsultationNote": {
    "$ref": "#/components/schemas/AmatePlacements"
  },
  "amate.processRecording": {
    "$ref": "#/components/schemas/AmateProcessRecordingResult"
  },
  "amate.rewriteConsultation": {
    "$ref": "#/components/schemas/AmateConsultation"
  },
  "amate.updateConsultation": {
    "$ref": "#/components/schemas/AmateConsultation"
  },
  "amate.updateOrganization": {
    "$ref": "#/components/schemas/AmateOrganizationContext"
  },
  "amate.updatePatient": {
    "$ref": "#/components/schemas/AmatePatient"
  },
  "amate.updateProfile": {
    "$ref": "#/components/schemas/AmateProfile"
  },
  "amate.updateRecording": {
    "$ref": "#/components/schemas/AmateRecording"
  },
  "amate.updateSite": {
    "$ref": "#/components/schemas/AmateSite"
  },
  "amate.updateTemplate": {
    "$ref": "#/components/schemas/AmateTemplate"
  },
  "amate.validateConsultation": {
    "$ref": "#/components/schemas/AmateConsultation"
  },
  "integrations.adres.lookupAffiliation": {
    "$ref": "#/components/schemas/AdresAffiliationLookup"
  },
  "integrations.axxa.lookupAuthorizations": {
    "$ref": "#/components/schemas/AxxaLookupAuthorizationsResult"
  },
  "integrations.axxa.lookupCoverage": {
    "$ref": "#/components/schemas/AxxaLookupCoverageResult"
  },
  "integrations.axxa.lookupEligibility": {
    "$ref": "#/components/schemas/AxxaLookupEligibilityResult"
  },
  "integrations.colmedica.lookupAuthorizations": {
    "$ref": "#/components/schemas/ColmedicaLookupAuthorizationsResult"
  },
  "integrations.colmedica.lookupPlans": {
    "$ref": "#/components/schemas/ColmedicaLookupPlansResult"
  },
  "integrations.coomeva.lookupAuthorizations": {
    "$ref": "#/components/schemas/CoomevaLookupAuthorizationsResult"
  },
  "integrations.famisanar.getConnection": {
    "$ref": "#/components/schemas/FamisanarGetConnectionResult"
  },
  "integrations.famisanar.lookupAffiliation": {
    "$ref": "#/components/schemas/FamisanarLookupAffiliationResult"
  },
  "integrations.famisanar.verifyLogin": {
    "$ref": "#/components/schemas/FamisanarVerifyLoginResult"
  },
  "integrations.gmedic.listAgendas": {
    "$ref": "#/components/schemas/GmedicAgendasPage"
  },
  "integrations.gmedic.listAppointments": {
    "$ref": "#/components/schemas/GmedicAppointmentsPage"
  },
  "integrations.liberty-hdi.lookupAuthorizations": {
    "$ref": "#/components/schemas/LibertyHdiLookupAuthorizationsResult"
  },
  "integrations.medplus.lookupAuthorizations": {
    "$ref": "#/components/schemas/MedplusLookupAuthorizationsResult"
  },
  "integrations.oficlinic.cancelAppointment": {
    "$ref": "#/components/schemas/OficlinicAppointmentCancellation"
  },
  "integrations.oficlinic.correctPatient": {
    "$ref": "#/components/schemas/OficlinicPatientUpdate"
  },
  "integrations.oficlinic.createAppointment": {
    "$ref": "#/components/schemas/OficlinicAppointmentBooking"
  },
  "integrations.oficlinic.createPatient": {
    "$ref": "#/components/schemas/OficlinicPatientRegistration"
  },
  "integrations.oficlinic.exportRipsPeriod": {
    "$ref": "#/components/schemas/OficlinicOficlinicBillingExport"
  },
  "integrations.oficlinic.getAppointmentReport": {
    "$ref": "#/components/schemas/OficlinicAppointmentReport"
  },
  "integrations.oficlinic.getClinicalHistory": {
    "$ref": "#/components/schemas/OficlinicClinicalHistoryLookup"
  },
  "integrations.oficlinic.getDailyRoster": {
    "$ref": "#/components/schemas/OficlinicDailyRosterPage"
  },
  "integrations.oficlinic.getPayer": {
    "$ref": "#/components/schemas/OficlinicPayerDetail"
  },
  "integrations.oficlinic.listAppointmentContacts": {
    "$ref": "#/components/schemas/OficlinicAppointmentContactPage"
  },
  "integrations.oficlinic.listBookingProfessionals": {
    "$ref": "#/components/schemas/OficlinicBookingProfessionalPage"
  },
  "integrations.oficlinic.listBookingRooms": {
    "$ref": "#/components/schemas/OficlinicBookingRoomPage"
  },
  "integrations.oficlinic.listCatalog": {
    "$ref": "#/components/schemas/OficlinicCatalogPage"
  },
  "integrations.oficlinic.listClinicalExports": {
    "$ref": "#/components/schemas/OficlinicClinicalExportPage"
  },
  "integrations.oficlinic.listClinicalHistories": {
    "$ref": "#/components/schemas/OficlinicClinicalHistoryPage"
  },
  "integrations.oficlinic.listPatients": {
    "$ref": "#/components/schemas/OficlinicDirectoryPatientPage"
  },
  "integrations.oficlinic.listPayers": {
    "$ref": "#/components/schemas/OficlinicPayerPage"
  },
  "integrations.oficlinic.listProfessionals": {
    "$ref": "#/components/schemas/OficlinicProfessionalPage"
  },
  "integrations.oficlinic.listStudies": {
    "$ref": "#/components/schemas/OficlinicStudyPage"
  },
  "integrations.oficlinic.lookupClinicalHistory": {
    "$ref": "#/components/schemas/OficlinicClinicalHistoryLookup"
  },
  "integrations.oficlinic.lookupPatient": {
    "$ref": "#/components/schemas/OficlinicLookupPatientResult"
  },
  "integrations.oficlinic.rescheduleAppointment": {
    "$ref": "#/components/schemas/OficlinicAppointmentReschedule"
  },
  "integrations.oficlinic.searchBookingSlots": {
    "$ref": "#/components/schemas/OficlinicBookingSlotSearch"
  },
  "integrations.oficlinic.searchServices": {
    "$ref": "#/components/schemas/OficlinicServiceSearchPage"
  },
  "integrations.oficlinic.verifyLogin": {
    "$ref": "#/components/schemas/OficlinicVerifiedLogin"
  },
  "integrations.pijaos-salud.lookupAffiliation": {
    "$ref": "#/components/schemas/PijaosSaludLookupAffiliationResult"
  },
  "integrations.pijaos-salud.verifyLogin": {
    "$ref": "#/components/schemas/PijaosSaludVerifyLoginResult"
  },
  "integrations.policia-colombia.lookupJudicialRecord": {
    "$ref": "#/components/schemas/PoliciaColombiaJudicialRecord",
    "description": "A matching source document does not authenticate the bearer. A judicial statement describes pending matters as of its observation time."
  },
  "integrations.salud-total.countNotices": {
    "$ref": "#/components/schemas/SaludTotalCountNoticesResult"
  },
  "integrations.salud-total.listAuthorizations": {
    "$ref": "#/components/schemas/SaludTotalAuthorizationPage"
  },
  "integrations.salud-total.lookupAffiliation": {
    "$ref": "#/components/schemas/SaludTotalAffiliationLookup"
  },
  "integrations.salud-total.lookupAuthorizations": {
    "$ref": "#/components/schemas/SaludTotalLookupAuthorizationsResult"
  },
  "integrations.salud-total.lookupFilings": {
    "$ref": "#/components/schemas/SaludTotalRecordAvailability"
  },
  "integrations.salud-total.lookupInvoice": {
    "$ref": "#/components/schemas/SaludTotalInvoiceLookupResult"
  },
  "integrations.salud-total.verifyLogin": {
    "$ref": "#/components/schemas/SaludTotalVerifyLoginResult"
  },
  "integrations.sanitas.lookupAffiliation": {
    "$ref": "#/components/schemas/SanitasLookupAffiliationResult"
  },
  "integrations.sanitas.verifyLogin": {
    "$ref": "#/components/schemas/SanitasVerifyLoginResult"
  },
  "integrations.sisben.lookupClassification": {
    "$ref": "#/components/schemas/SisbenLookupClassificationResult"
  },
  "integrations.sura.bookAppointment": {
    "$ref": "#/components/schemas/SuraBookAppointmentResult"
  },
  "integrations.sura.cancelAppointment": {
    "$ref": "#/components/schemas/SuraCancelAppointmentResult"
  },
  "integrations.sura.getAgendaInventory": {
    "$ref": "#/components/schemas/SuraGetAgendaInventoryResult"
  },
  "integrations.sura.getOperation": {
    "$ref": "#/components/schemas/SuraGetOperationResult"
  },
  "integrations.sura.listAppointments": {
    "$ref": "#/components/schemas/SuraListAppointmentsResult"
  },
  "integrations.sura.listAuthorizations": {
    "$ref": "#/components/schemas/SuraListAuthorizationsResult"
  },
  "integrations.sura.listProfessionals": {
    "$ref": "#/components/schemas/SuraProfessionalPage"
  },
  "integrations.sura.listServices": {
    "$ref": "#/components/schemas/SuraServicePage"
  },
  "integrations.sura.lookupAuthorization": {
    "$ref": "#/components/schemas/SuraLookupAuthorizationResult"
  },
  "integrations.sura.lookupCopayHistory": {
    "$ref": "#/components/schemas/SuraLookupCopayHistoryResult"
  },
  "integrations.sura.lookupEligibility": {
    "$ref": "#/components/schemas/SuraLookupEligibilityResult"
  },
  "integrations.sura.prepareAppointment": {
    "$ref": "#/components/schemas/SuraPrepareAppointmentResult"
  },
  "integrations.sura.verifyLogin": {
    "$ref": "#/components/schemas/SuraSuraVerifiedLogin"
  },
  "integrations.visoft.cancelAppointment": {
    "$ref": "#/components/schemas/VisoftCancellation"
  },
  "integrations.visoft.correctPatient": {
    "$ref": "#/components/schemas/VisoftPatient"
  },
  "integrations.visoft.createAppointment": {
    "$ref": "#/components/schemas/VisoftBooking"
  },
  "integrations.visoft.createPatient": {
    "$ref": "#/components/schemas/VisoftPatientRegistration"
  },
  "integrations.visoft.getAdmissionInventory": {
    "$ref": "#/components/schemas/VisoftAdmissionInventory"
  },
  "integrations.visoft.getAppointmentInventory": {
    "$ref": "#/components/schemas/VisoftAppointmentInventory"
  },
  "integrations.visoft.getClinic": {
    "$ref": "#/components/schemas/VisoftClinic"
  },
  "integrations.visoft.getOrder": {
    "$ref": "#/components/schemas/VisoftOrderDetail"
  },
  "integrations.visoft.getServiceCatalog": {
    "$ref": "#/components/schemas/VisoftServiceCatalog"
  },
  "integrations.visoft.listAppointments": {
    "$ref": "#/components/schemas/VisoftAssignedAppointmentPage"
  },
  "integrations.visoft.listContracts": {
    "$ref": "#/components/schemas/VisoftContractPage"
  },
  "integrations.visoft.listProfessionals": {
    "$ref": "#/components/schemas/VisoftProfessionalPage"
  },
  "integrations.visoft.listServices": {
    "$ref": "#/components/schemas/VisoftContractServicePage"
  },
  "integrations.visoft.lookupAppointmentReceipt": {
    "$ref": "#/components/schemas/VisoftAppointmentReceipt"
  },
  "integrations.visoft.lookupAvailability": {
    "$ref": "#/components/schemas/VisoftAvailability"
  },
  "integrations.visoft.lookupClinicalHistory": {
    "$ref": "#/components/schemas/VisoftClinicalHistoryLookup"
  },
  "integrations.visoft.lookupOrders": {
    "$ref": "#/components/schemas/VisoftOrderPage"
  },
  "integrations.visoft.lookupPatient": {
    "$ref": "#/components/schemas/VisoftPatientLookup"
  },
  "integrations.visoft.verifyLogin": {
    "$ref": "#/components/schemas/VisoftVerifiedLogin"
  },
  "manglar.askComplete": {
    "$ref": "#/components/schemas/ManglarCompleteAnswerPage"
  },
  "manglar.askDue": {
    "$ref": "#/components/schemas/ManglarDueAnswerPage"
  },
  "manglar.askMember": {
    "$ref": "#/components/schemas/ManglarMemberAnswer"
  },
  "manglar.askOpen": {
    "$ref": "#/components/schemas/ManglarOpenAnswerPage"
  },
  "manglar.countCallsByOutcome": {
    "$ref": "#/components/schemas/ManglarCallsByOutcome"
  },
  "manglar.exportRips": {
    "$ref": "#/components/schemas/ManglarRipsExport"
  },
  "manglar.findCode": {
    "$ref": "#/components/schemas/ManglarCodeFinding"
  },
  "manglar.findPatientByDocument": {
    "$ref": "#/components/schemas/ManglarPatientMatch"
  },
  "manglar.getDefinition": {
    "$ref": "#/components/schemas/ManglarDefinition"
  },
  "manglar.getPatient": {
    "$ref": "#/components/schemas/ManglarPatient"
  },
  "manglar.getPatientSummary": {
    "$ref": "#/components/schemas/ManglarPatientSummary"
  },
  "manglar.getRipsUpload": {
    "$ref": "#/components/schemas/ManglarRipsUploadDetail"
  },
  "manglar.getSender": {
    "$ref": "#/components/schemas/ManglarGetSenderResult"
  },
  "manglar.listCatalogs": {
    "$ref": "#/components/schemas/ManglarCatalogPage"
  },
  "manglar.listDefinitions": {
    "$ref": "#/components/schemas/ManglarDefinitionList"
  },
  "manglar.listPatientPayers": {
    "$ref": "#/components/schemas/ManglarPatientPayerPage"
  },
  "manglar.listPatientRecord": {
    "$ref": "#/components/schemas/ManglarRecordEntryPage"
  },
  "manglar.listPatientTimeline": {
    "$ref": "#/components/schemas/ManglarTimelineEntryPage"
  },
  "manglar.listRipsUploads": {
    "$ref": "#/components/schemas/ManglarRipsUploadPage"
  },
  "manglar.listSavedQueries": {
    "$ref": "#/components/schemas/ManglarSavedQueryList"
  },
  "manglar.listValueSetCodes": {
    "$ref": "#/components/schemas/ManglarValueSetCodes"
  },
  "manglar.listValueSets": {
    "$ref": "#/components/schemas/ManglarValueSetList"
  },
  "manglar.makeStatement": {
    "$ref": "#/components/schemas/ManglarStatementReceipt"
  },
  "manglar.mapCodes": {
    "$ref": "#/components/schemas/ManglarCodeTranslations"
  },
  "manglar.recordCodeMaps": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
  },
  "manglar.recordCohortAction": {
    "$ref": "#/components/schemas/ManglarCohortActionReceipt"
  },
  "manglar.recordEntityLinks": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
  },
  "manglar.recordFieldDefinitions": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
  },
  "manglar.recordRules": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
  },
  "manglar.recordValueSetCodes": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
  },
  "manglar.runSavedQuery": {
    "$ref": "#/components/schemas/ManglarSqlResult"
  },
  "manglar.runSql": {
    "$ref": "#/components/schemas/ManglarSqlResult"
  },
  "manglar.saveQuery": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
  },
  "manglar.submitBatch": {
    "$ref": "#/components/schemas/ManglarInboxReceipt"
  },
  "manglar.submitRips": {
    "$ref": "#/components/schemas/ManglarRipsReceipt"
  },
  "manglar.submitRipsPeriod": {
    "$ref": "#/components/schemas/ManglarRipsPeriodReceipt"
  },
  "manglar.takeCut": {
    "$ref": "#/components/schemas/ManglarCutReceipt"
  },
  "manglar.uploadRips": {
    "$ref": "#/components/schemas/ManglarRipsUpload"
  },
  "raiz.authorizeMcpServer": {
    "$ref": "#/components/schemas/RaizAuthorizeMcpServerResult"
  },
  "raiz.cancelTask": {
    "$ref": "#/components/schemas/RaizTask"
  },
  "raiz.completeMcpAuthorization": {
    "$ref": "#/components/schemas/RaizMcpServer"
  },
  "raiz.continueConversation": {
    "$ref": "#/components/schemas/RaizConversation"
  },
  "raiz.countContacts": {
    "$ref": "#/components/schemas/RaizCount"
  },
  "raiz.countConversations": {
    "$ref": "#/components/schemas/RaizConversationCount"
  },
  "raiz.createAgent": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.createAgentBranch": {
    "$ref": "#/components/schemas/RaizAgentBranch"
  },
  "raiz.createBulletin": {
    "$ref": "#/components/schemas/RaizBulletin"
  },
  "raiz.createCampaign": {
    "$ref": "#/components/schemas/RaizCampaign"
  },
  "raiz.createChannel": {
    "$ref": "#/components/schemas/RaizChannel"
  },
  "raiz.createContact": {
    "$ref": "#/components/schemas/RaizContact"
  },
  "raiz.createConversation": {
    "$ref": "#/components/schemas/RaizConversation"
  },
  "raiz.createConversationView": {
    "$ref": "#/components/schemas/RaizConversationView"
  },
  "raiz.createDefinition": {
    "$ref": "#/components/schemas/RaizDefinition"
  },
  "raiz.createEvalCase": {
    "$ref": "#/components/schemas/RaizEvalCase"
  },
  "raiz.createEvalRun": {
    "$ref": "#/components/schemas/RaizEvalRun"
  },
  "raiz.createFact": {
    "$ref": "#/components/schemas/RaizFact"
  },
  "raiz.createFile": {
    "$ref": "#/components/schemas/RaizFileRecord"
  },
  "raiz.createInboxSession": {
    "$ref": "#/components/schemas/RaizInboxSession"
  },
  "raiz.createKnowledgeDocument": {
    "$ref": "#/components/schemas/RaizKnowledgeDocument"
  },
  "raiz.createMcpServer": {
    "$ref": "#/components/schemas/RaizMcpServer"
  },
  "raiz.createProfile": {
    "$ref": "#/components/schemas/RaizProfile"
  },
  "raiz.createSuppression": {
    "$ref": "#/components/schemas/RaizSuppression"
  },
  "raiz.createTemplate": {
    "$ref": "#/components/schemas/RaizTemplate"
  },
  "raiz.createWhatsAppTestSession": {
    "$ref": "#/components/schemas/RaizWhatsAppTestSession"
  },
  "raiz.deleteAgent": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteAgentBranch": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteBulletin": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteCampaign": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteChannel": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteContact": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteConversation": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteConversationView": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteDefinition": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteFile": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteInboxSession": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteKnowledgeDocument": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteMcpServer": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteProfile": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteSuppression": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteTemplate": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.deleteWhatsAppTestSession": {
    "$ref": "#/components/schemas/RaizDeletedObject"
  },
  "raiz.getAgent": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.getAgentBranch": {
    "$ref": "#/components/schemas/RaizAgentBranch"
  },
  "raiz.getAgentVersion": {
    "$ref": "#/components/schemas/RaizAgentVersion"
  },
  "raiz.getBulletin": {
    "$ref": "#/components/schemas/RaizBulletin"
  },
  "raiz.getCampaign": {
    "$ref": "#/components/schemas/RaizCampaign"
  },
  "raiz.getChannel": {
    "$ref": "#/components/schemas/RaizChannel"
  },
  "raiz.getContact": {
    "$ref": "#/components/schemas/RaizContact"
  },
  "raiz.getConversation": {
    "$ref": "#/components/schemas/RaizConversation"
  },
  "raiz.getConversationView": {
    "$ref": "#/components/schemas/RaizConversationView"
  },
  "raiz.getDefinition": {
    "$ref": "#/components/schemas/RaizDefinition"
  },
  "raiz.getEvalRun": {
    "$ref": "#/components/schemas/RaizEvalRun"
  },
  "raiz.getFile": {
    "$ref": "#/components/schemas/RaizFileRecord"
  },
  "raiz.getKnowledgeDocument": {
    "$ref": "#/components/schemas/RaizKnowledgeDocument"
  },
  "raiz.getMcpServer": {
    "$ref": "#/components/schemas/RaizMcpServer"
  },
  "raiz.getOrganization": {
    "$ref": "#/components/schemas/RaizOrganization"
  },
  "raiz.getProfile": {
    "$ref": "#/components/schemas/RaizProfile"
  },
  "raiz.getReport": {
    "$ref": "#/components/schemas/RaizReport"
  },
  "raiz.getSession": {
    "$ref": "#/components/schemas/RaizSession"
  },
  "raiz.getTask": {
    "$ref": "#/components/schemas/RaizTask"
  },
  "raiz.getWhatsAppTestSession": {
    "$ref": "#/components/schemas/RaizWhatsAppTestSession"
  },
  "raiz.importContacts": {
    "$ref": "#/components/schemas/RaizTask"
  },
  "raiz.listAgentBranches": {
    "$ref": "#/components/schemas/RaizAgentBranchPage"
  },
  "raiz.listAgents": {
    "$ref": "#/components/schemas/RaizAgentPage"
  },
  "raiz.listAgentVersions": {
    "$ref": "#/components/schemas/RaizAgentVersionPage"
  },
  "raiz.listAssignees": {
    "$ref": "#/components/schemas/RaizAssigneeList"
  },
  "raiz.listBulletins": {
    "$ref": "#/components/schemas/RaizBulletinPage"
  },
  "raiz.listCampaigns": {
    "$ref": "#/components/schemas/RaizCampaignPage"
  },
  "raiz.listChanges": {
    "$ref": "#/components/schemas/RaizChangePage"
  },
  "raiz.listChannels": {
    "$ref": "#/components/schemas/RaizChannelPage"
  },
  "raiz.listConnections": {
    "$ref": "#/components/schemas/RaizConnectionPage"
  },
  "raiz.listContacts": {
    "$ref": "#/components/schemas/RaizContactPage"
  },
  "raiz.listConversations": {
    "$ref": "#/components/schemas/RaizConversationPage"
  },
  "raiz.listConversationViews": {
    "$ref": "#/components/schemas/RaizConversationViewPage"
  },
  "raiz.listDefinitions": {
    "$ref": "#/components/schemas/RaizDefinitionPage"
  },
  "raiz.listEvalCases": {
    "$ref": "#/components/schemas/RaizEvalCasePage"
  },
  "raiz.listFiles": {
    "$ref": "#/components/schemas/RaizFileRecordPage"
  },
  "raiz.listKnowledgeDocuments": {
    "$ref": "#/components/schemas/RaizKnowledgeDocumentPage"
  },
  "raiz.listMcpServers": {
    "$ref": "#/components/schemas/RaizMcpServerPage"
  },
  "raiz.listModels": {
    "$ref": "#/components/schemas/RaizReplyModelPage"
  },
  "raiz.listProfiles": {
    "$ref": "#/components/schemas/RaizProfilePage"
  },
  "raiz.listSuppressions": {
    "$ref": "#/components/schemas/RaizSuppressionPage"
  },
  "raiz.listTasks": {
    "$ref": "#/components/schemas/RaizTaskPage"
  },
  "raiz.listTemplates": {
    "$ref": "#/components/schemas/RaizTemplatePage"
  },
  "raiz.listVoices": {
    "$ref": "#/components/schemas/RaizVoicePage"
  },
  "raiz.mergeContacts": {
    "$ref": "#/components/schemas/RaizContact"
  },
  "raiz.promoteAgentBranch": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.publishAgent": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.rebaseAgentBranch": {
    "$ref": "#/components/schemas/RaizAgentBranchRebase"
  },
  "raiz.renewChannelSetup": {
    "$ref": "#/components/schemas/RaizChannel"
  },
  "raiz.renewInboxSession": {
    "$ref": "#/components/schemas/RaizRenewInboxSessionResult"
  },
  "raiz.restoreAgentVersion": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.retryTask": {
    "$ref": "#/components/schemas/RaizTask"
  },
  "raiz.searchKnowledge": {
    "$ref": "#/components/schemas/RaizKnowledgePassagePage"
  },
  "raiz.sendDailyReport": {
    "$ref": "#/components/schemas/RaizSendDailyReportResult"
  },
  "raiz.sendMessage": {
    "$ref": "#/components/schemas/RaizMessage"
  },
  "raiz.startCampaign": {
    "$ref": "#/components/schemas/RaizCampaign"
  },
  "raiz.updateAgent": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.updateAgentBranch": {
    "$ref": "#/components/schemas/RaizAgentBranch"
  },
  "raiz.updateBulletin": {
    "$ref": "#/components/schemas/RaizBulletin"
  },
  "raiz.updateCampaign": {
    "$ref": "#/components/schemas/RaizCampaign"
  },
  "raiz.updateChannel": {
    "$ref": "#/components/schemas/RaizChannel"
  },
  "raiz.updateContact": {
    "$ref": "#/components/schemas/RaizContact"
  },
  "raiz.updateConversation": {
    "$ref": "#/components/schemas/RaizConversation"
  },
  "raiz.updateConversationView": {
    "$ref": "#/components/schemas/RaizConversationView"
  },
  "raiz.updateDefinition": {
    "$ref": "#/components/schemas/RaizDefinition"
  },
  "raiz.updateEvalCase": {
    "$ref": "#/components/schemas/RaizEvalCase"
  },
  "raiz.updateFact": {
    "$ref": "#/components/schemas/RaizFact"
  },
  "raiz.updateFile": {
    "$ref": "#/components/schemas/RaizFileRecord"
  },
  "raiz.updateKnowledgeDocument": {
    "$ref": "#/components/schemas/RaizKnowledgeDocument"
  },
  "raiz.updateMcpServer": {
    "$ref": "#/components/schemas/RaizMcpServer"
  },
  "raiz.updateOrganization": {
    "$ref": "#/components/schemas/RaizOrganization"
  },
  "raiz.updateProfile": {
    "$ref": "#/components/schemas/RaizProfile"
  },
  "raiz.verifyChannel": {
    "$ref": "#/components/schemas/RaizChannel"
  },
  "raiz.withdrawAgentBranch": {
    "$ref": "#/components/schemas/RaizAgentBranchWithdrawal"
  }
};
