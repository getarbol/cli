// Generated from the pinned Arbol release by Cloudflare Forge. Do not edit.
export const resultSchemas: Record<string, object> = {
  "agenda.addAgentWaitlistEntry": {
    "$ref": "#/components/schemas/AgendaWaitlistEntry"
  },
  "agenda.addPatientNote": {
    "$ref": "#/components/schemas/AgendaAddPatientNoteResult"
  },
  "agenda.archivePatient": {
    "$ref": "#/components/schemas/AgendaArchivePatientResult"
  },
  "agenda.bookAgentAppointment": {
    "$ref": "#/components/schemas/AgendaBooking"
  },
  "agenda.cancelAgentAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.cancelPatientRecall": {
    "$ref": "#/components/schemas/AgendaCancelPatientRecallResult"
  },
  "agenda.createAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.createBinding": {
    "$ref": "#/components/schemas/AgendaCreateBindingResult"
  },
  "agenda.createBlock": {
    "$ref": "#/components/schemas/AgendaCreateBlockResult"
  },
  "agenda.createHold": {
    "$ref": "#/components/schemas/AgendaCreateHoldResult"
  },
  "agenda.createLocation": {
    "$ref": "#/components/schemas/AgendaLocation"
  },
  "agenda.createOffering": {
    "$ref": "#/components/schemas/AgendaOffering"
  },
  "agenda.createPatient": {
    "$ref": "#/components/schemas/AgendaCreatePatientResult"
  },
  "agenda.createPatientRecall": {
    "$ref": "#/components/schemas/AgendaCreatePatientRecallResult"
  },
  "agenda.createPayers": {
    "$ref": "#/components/schemas/AgendaCreatePayersResult"
  },
  "agenda.createProfile": {
    "$ref": "#/components/schemas/AgendaCreateProfileResult"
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
  "agenda.createSlotOffer": {
    "$ref": "#/components/schemas/AgendaCreateSlotOfferResult"
  },
  "agenda.createWaitlistEntry": {
    "$ref": "#/components/schemas/AgendaWaitlistEntry"
  },
  "agenda.deleteBrandingLogo": {
    "$ref": "#/components/schemas/AgendaDeleteBrandingLogoResult"
  },
  "agenda.deletePatientFile": {
    "$ref": "#/components/schemas/AgendaDeletePatientFileResult"
  },
  "agenda.deletePatientNote": {
    "$ref": "#/components/schemas/AgendaDeletePatientNoteResult"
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
  "agenda.getAppointmentHistory": {
    "$ref": "#/components/schemas/AgendaGetAppointmentHistoryResult"
  },
  "agenda.getAppointmentNotifications": {
    "$ref": "#/components/schemas/AgendaGetAppointmentNotificationsResult"
  },
  "agenda.getAppointmentReport": {
    "$ref": "#/components/schemas/AgendaGetAppointmentReportResult"
  },
  "agenda.getAppointmentSlip": {
    "$ref": "#/components/schemas/AgendaGetAppointmentSlipResult"
  },
  "agenda.getAppointmentStats": {
    "$ref": "#/components/schemas/AgendaGetAppointmentStatsResult"
  },
  "agenda.getArbolIntegration": {
    "$ref": "#/components/schemas/AgendaGetArbolIntegrationResult"
  },
  "agenda.getAvailability": {
    "$ref": "#/components/schemas/AgendaSlotPage"
  },
  "agenda.getCatalog": {
    "$ref": "#/components/schemas/AgendaGetCatalogResult"
  },
  "agenda.getCatalogRemovalCapabilities": {
    "$ref": "#/components/schemas/AgendaGetCatalogRemovalCapabilitiesResult"
  },
  "agenda.getDailyAgendaReport": {
    "$ref": "#/components/schemas/AgendaGetDailyAgendaReportResult"
  },
  "agenda.getFirstAvailable": {
    "$ref": "#/components/schemas/AgendaFirstAvailability"
  },
  "agenda.getIntakeSettings": {
    "$ref": "#/components/schemas/AgendaGetIntakeSettingsResult"
  },
  "agenda.getNotificationSettings": {
    "$ref": "#/components/schemas/AgendaGetNotificationSettingsResult"
  },
  "agenda.getOfferingRemoval": {
    "$ref": "#/components/schemas/AgendaGetOfferingRemovalResult"
  },
  "agenda.getOrganization": {
    "$ref": "#/components/schemas/AgendaGetOrganizationResult"
  },
  "agenda.getOverview": {
    "$ref": "#/components/schemas/AgendaGetOverviewResult"
  },
  "agenda.getPatient": {
    "$ref": "#/components/schemas/AgendaGetPatientResult"
  },
  "agenda.getPatientFollowupSettings": {
    "$ref": "#/components/schemas/AgendaGetPatientFollowupSettingsResult"
  },
  "agenda.getPatientHistory": {
    "$ref": "#/components/schemas/AgendaGetPatientHistoryResult"
  },
  "agenda.getProfileVersion": {
    "$ref": "#/components/schemas/AgendaGetProfileVersionResult"
  },
  "agenda.getReportSettings": {
    "$ref": "#/components/schemas/AgendaGetReportSettingsResult"
  },
  "agenda.getResourceRemoval": {
    "$ref": "#/components/schemas/AgendaGetResourceRemovalResult"
  },
  "agenda.getServiceRemoval": {
    "$ref": "#/components/schemas/AgendaGetServiceRemovalResult"
  },
  "agenda.getServicesAt": {
    "$ref": "#/components/schemas/AgendaGetServicesAtResult"
  },
  "agenda.getSession": {
    "$ref": "#/components/schemas/AgendaGetSessionResult"
  },
  "agenda.grantPatientFollowupConsent": {
    "$ref": "#/components/schemas/AgendaGrantPatientFollowupConsentResult"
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
  "agenda.listBindings": {
    "$ref": "#/components/schemas/AgendaListBindingsResult"
  },
  "agenda.listBlocks": {
    "$ref": "#/components/schemas/AgendaListBlocksResult"
  },
  "agenda.listFrequentServices": {
    "$ref": "#/components/schemas/AgendaListFrequentServicesResult"
  },
  "agenda.listLocations": {
    "$ref": "#/components/schemas/AgendaLocationPage"
  },
  "agenda.listOfferings": {
    "$ref": "#/components/schemas/AgendaOfferingPage"
  },
  "agenda.listPatientFiles": {
    "$ref": "#/components/schemas/AgendaListPatientFilesResult"
  },
  "agenda.listPatientFollowupConsents": {
    "$ref": "#/components/schemas/AgendaListPatientFollowupConsentsResult"
  },
  "agenda.listPatientFollowups": {
    "$ref": "#/components/schemas/AgendaPatientFollowupPage"
  },
  "agenda.listPatientNotes": {
    "$ref": "#/components/schemas/AgendaListPatientNotesResult"
  },
  "agenda.listPatientRecalls": {
    "$ref": "#/components/schemas/AgendaListPatientRecallsResult"
  },
  "agenda.listPatients": {
    "$ref": "#/components/schemas/AgendaListPatientsResult"
  },
  "agenda.listPayers": {
    "$ref": "#/components/schemas/AgendaListPayersResult"
  },
  "agenda.listPeople": {
    "$ref": "#/components/schemas/AgendaListPeopleResult"
  },
  "agenda.listProfiles": {
    "$ref": "#/components/schemas/AgendaListProfilesResult"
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
  "agenda.listSlotOffers": {
    "$ref": "#/components/schemas/AgendaListSlotOffersResult"
  },
  "agenda.listVisitSurveyResponses": {
    "$ref": "#/components/schemas/AgendaVisitSurveyResponsePage"
  },
  "agenda.listWaitlist": {
    "$ref": "#/components/schemas/AgendaWaitlistEntryPage"
  },
  "agenda.overbookAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.previewOfferingRemoval": {
    "$ref": "#/components/schemas/AgendaPreviewOfferingRemovalResult"
  },
  "agenda.previewResourceRemoval": {
    "$ref": "#/components/schemas/AgendaPreviewResourceRemovalResult"
  },
  "agenda.previewServiceRemoval": {
    "$ref": "#/components/schemas/AgendaPreviewServiceRemovalResult"
  },
  "agenda.publishProfileVersion": {
    "$ref": "#/components/schemas/AgendaPublishProfileVersionResult"
  },
  "agenda.registerSelf": {
    "$ref": "#/components/schemas/AgendaRegisterSelfResult"
  },
  "agenda.releaseBlock": {
    "$ref": "#/components/schemas/AgendaReleaseBlockResult"
  },
  "agenda.releaseHold": {
    "$ref": "#/components/schemas/AgendaReleaseHoldResult"
  },
  "agenda.removeOffering": {
    "$ref": "#/components/schemas/AgendaRemoveOfferingResult"
  },
  "agenda.removeResource": {
    "$ref": "#/components/schemas/AgendaRemoveResourceResult"
  },
  "agenda.removeService": {
    "$ref": "#/components/schemas/AgendaRemoveServiceResult"
  },
  "agenda.replaceScheduleRules": {
    "$ref": "#/components/schemas/AgendaReplaceScheduleRulesResult"
  },
  "agenda.reportClientFailure": {
    "$ref": "#/components/schemas/AgendaEmpty"
  },
  "agenda.rescheduleAgentAppointment": {
    "$ref": "#/components/schemas/AgendaBooking"
  },
  "agenda.rescheduleAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.rescheduleOverbookAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.restorePatient": {
    "$ref": "#/components/schemas/AgendaRestorePatientResult"
  },
  "agenda.revokePatientFollowupConsent": {
    "$ref": "#/components/schemas/AgendaRevokePatientFollowupConsentResult"
  },
  "agenda.saveArbolIntegration": {
    "$ref": "#/components/schemas/AgendaSaveArbolIntegrationResult"
  },
  "agenda.saveIntakeSettings": {
    "$ref": "#/components/schemas/AgendaSaveIntakeSettingsResult"
  },
  "agenda.saveNotificationSettings": {
    "$ref": "#/components/schemas/AgendaSaveNotificationSettingsResult"
  },
  "agenda.saveOrganization": {
    "$ref": "#/components/schemas/AgendaSaveOrganizationResult"
  },
  "agenda.savePatientFollowupSettings": {
    "$ref": "#/components/schemas/AgendaSavePatientFollowupSettingsResult"
  },
  "agenda.saveReportSettings": {
    "$ref": "#/components/schemas/AgendaSaveReportSettingsResult"
  },
  "agenda.searchAppointments": {
    "$ref": "#/components/schemas/AgendaAppointmentPage"
  },
  "agenda.searchBookableOfferings": {
    "$ref": "#/components/schemas/AgendaBookableOfferingPage"
  },
  "agenda.sendAppointmentReminder": {
    "$ref": "#/components/schemas/AgendaSendAppointmentReminderResult"
  },
  "agenda.sendDailyReport": {
    "$ref": "#/components/schemas/AgendaSendDailyReportResult"
  },
  "agenda.sendTestNotification": {
    "$ref": "#/components/schemas/AgendaSendTestNotificationResult"
  },
  "agenda.setPersonAgenda": {
    "$ref": "#/components/schemas/AgendaSetPersonAgendaResult"
  },
  "agenda.startOfferingRemoval": {
    "$ref": "#/components/schemas/AgendaStartOfferingRemovalResult"
  },
  "agenda.startResourceRemoval": {
    "$ref": "#/components/schemas/AgendaStartResourceRemovalResult"
  },
  "agenda.startServiceRemoval": {
    "$ref": "#/components/schemas/AgendaStartServiceRemovalResult"
  },
  "agenda.updateAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.updateAppointmentStatus": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.updateBinding": {
    "$ref": "#/components/schemas/AgendaUpdateBindingResult"
  },
  "agenda.updateLocation": {
    "$ref": "#/components/schemas/AgendaLocation"
  },
  "agenda.updateOffering": {
    "$ref": "#/components/schemas/AgendaOffering"
  },
  "agenda.updatePatient": {
    "$ref": "#/components/schemas/AgendaUpdatePatientResult"
  },
  "agenda.updatePayer": {
    "$ref": "#/components/schemas/AgendaUpdatePayerResult"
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
  "agenda.withdrawSlotOffer": {
    "$ref": "#/components/schemas/AgendaWithdrawSlotOfferResult"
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateConcept"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "amate.listConsultations": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateConsultationSummary"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "amate.listMemberRoles": {
    "type": "array",
    "items": {
      "type": "object",
      "required": [
        "role",
        "inherited"
      ],
      "properties": {
        "role": {
          "type": "string",
          "description": "An organization role slug."
        },
        "inherited": {
          "type": "boolean",
          "description": "Whether the grant comes from a group."
        }
      },
      "additionalProperties": false
    }
  },
  "amate.listPatients": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmatePatient"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "amate.listRecordings": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateRecording"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "amate.listRoles": {
    "type": "array",
    "items": {
      "type": "object",
      "required": [
        "slug",
        "editable"
      ],
      "properties": {
        "slug": {
          "type": "string",
          "description": "A role slug in this organization."
        },
        "editable": {
          "type": "boolean",
          "description": "Whether the practice can offer it without granting another product."
        }
      },
      "additionalProperties": false
    }
  },
  "amate.listSites": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateSite"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "amate.listTemplates": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateTemplateSummary"
    }
  },
  "amate.listTemplateVersions": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateTemplateVersionSummary"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "amate.listTerminologies": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateTerminologySummary"
    }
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
  "integrations.famisanar.getConnection": {
    "$ref": "#/components/schemas/FamisanarGetConnectionResult"
  },
  "integrations.famisanar.lookupAffiliation": {
    "$ref": "#/components/schemas/FamisanarLookupAffiliationResult"
  },
  "integrations.famisanar.verifyLogin": {
    "$ref": "#/components/schemas/FamisanarVerifyLoginResult"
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
  "integrations.oficlinic.getAppointmentReport": {
    "$ref": "#/components/schemas/OficlinicAppointmentReport"
  },
  "integrations.oficlinic.getClinicalHistory": {
    "$ref": "#/components/schemas/OficlinicClinicalHistoryLookup"
  },
  "integrations.oficlinic.getDailyRoster": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicDailyRosterAppointment"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.getPayer": {
    "$ref": "#/components/schemas/OficlinicPayerDetail"
  },
  "integrations.oficlinic.listAppointmentContacts": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicAppointmentContact"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.listBookingProfessionals": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicBookingProfessional"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.listBookingRooms": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicBookingRoom"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.listCatalog": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicCatalogItem"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.listClinicalExports": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicClinicalExportBatch"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.listClinicalHistories": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicClinicalHistory"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.listPatients": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicDirectoryPatient"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.listPayers": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicPayer"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.listProfessionals": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicProfessional"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.listStudies": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicStudy"
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicServiceSearchResult"
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/SaludTotalAuthorization"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.salud-total.lookupAffiliation": {
    "$ref": "#/components/schemas/SaludTotalAffiliationLookup"
  },
  "integrations.salud-total.lookupAuthorizations": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/SaludTotalAuthorization"
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
  "integrations.sura.createConnection": {
    "$ref": "#/components/schemas/SuraConnectionInvitation"
  },
  "integrations.sura.deleteConnection": {
    "$ref": "#/components/schemas/SuraDeletedObject"
  },
  "integrations.sura.getOperation": {
    "$ref": "#/components/schemas/SuraGetOperationResult"
  },
  "integrations.sura.listAuthorizations": {
    "$ref": "#/components/schemas/SuraListAuthorizationsResult"
  },
  "integrations.sura.listConnections": {
    "$ref": "#/components/schemas/SuraNativeConnectionPage"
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
  "integrations.visoft.cancelAppointment": {
    "$ref": "#/components/schemas/VisoftCancellation"
  },
  "integrations.visoft.correctPatient": {
    "$ref": "#/components/schemas/VisoftPatient"
  },
  "integrations.visoft.createAppointment": {
    "$ref": "#/components/schemas/VisoftBooking"
  },
  "integrations.visoft.createConnection": {
    "$ref": "#/components/schemas/VisoftConnectionInvitation"
  },
  "integrations.visoft.createKeyGrant": {
    "$ref": "#/components/schemas/VisoftConnectionKeyGrant"
  },
  "integrations.visoft.createPatient": {
    "$ref": "#/components/schemas/VisoftPatientRegistration"
  },
  "integrations.visoft.deleteConnection": {
    "$ref": "#/components/schemas/VisoftDeletedObject"
  },
  "integrations.visoft.deleteKeyGrant": {
    "$ref": "#/components/schemas/VisoftDeletedObject"
  },
  "integrations.visoft.getClinic": {
    "$ref": "#/components/schemas/VisoftClinic"
  },
  "integrations.visoft.getServiceCatalog": {
    "$ref": "#/components/schemas/VisoftServiceCatalog"
  },
  "integrations.visoft.listAppointments": {
    "$ref": "#/components/schemas/VisoftAssignedAppointmentPage"
  },
  "integrations.visoft.listClinics": {
    "$ref": "#/components/schemas/VisoftClinicPage"
  },
  "integrations.visoft.listConnections": {
    "$ref": "#/components/schemas/VisoftNativeConnectionPage"
  },
  "integrations.visoft.listContracts": {
    "$ref": "#/components/schemas/VisoftContractPage"
  },
  "integrations.visoft.listKeyGrants": {
    "$ref": "#/components/schemas/VisoftConnectionKeyGrantPage"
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
  "integrations.visoft.lookupPatient": {
    "$ref": "#/components/schemas/VisoftPatientLookup"
  },
  "manglar.askComplete": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/ManglarCompleteAnswer"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "manglar.askDue": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/ManglarDueAnswer"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "manglar.askOpen": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/ManglarOpenAnswer"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "manglar.countCallsByOutcome": {
    "$ref": "#/components/schemas/ManglarCallsByOutcome"
  },
  "manglar.exportRips": {
    "$ref": "#/components/schemas/ManglarRipsExport"
  },
  "manglar.findPatientByDocument": {
    "$ref": "#/components/schemas/ManglarPatientMatch"
  },
  "manglar.getPatient": {
    "$ref": "#/components/schemas/ManglarPatient"
  },
  "manglar.getPatientSummary": {
    "$ref": "#/components/schemas/ManglarPatientSummary"
  },
  "manglar.getSender": {
    "$ref": "#/components/schemas/ManglarGetSenderResult"
  },
  "manglar.listPatientPayers": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/ManglarPatientPayer"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "manglar.listPatientRecord": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/ManglarRecordEntry"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "manglar.listPatientTimeline": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/ManglarTimelineEntry"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "manglar.listSavedQueries": {
    "$ref": "#/components/schemas/ManglarSavedQueryList"
  },
  "manglar.recordCodeMaps": {
    "$ref": "#/components/schemas/ManglarBatchReceipt"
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
