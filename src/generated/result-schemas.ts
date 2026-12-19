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
  "agenda.appointments.getAppointmentHistory": {
    "$ref": "#/components/schemas/AgendaGetAppointmentHistoryResult"
  },
  "agenda.appointments.getAppointmentNotifications": {
    "$ref": "#/components/schemas/AgendaGetAppointmentNotificationsResult"
  },
  "agenda.appointments.getAppointmentSlip": {
    "$ref": "#/components/schemas/AgendaGetAppointmentSlipResult"
  },
  "agenda.appointments.getAppointmentStats": {
    "$ref": "#/components/schemas/AgendaGetAppointmentStatsResult"
  },
  "agenda.appointments.getOverview": {
    "$ref": "#/components/schemas/AgendaGetOverviewResult"
  },
  "agenda.appointments.list": {
    "$ref": "#/components/schemas/AgendaAppointmentPage"
  },
  "agenda.appointments.overbookAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.appointments.reschedule": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.appointments.rescheduleOverbookAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.appointments.search": {
    "$ref": "#/components/schemas/AgendaAppointmentPage"
  },
  "agenda.appointments.sendAppointmentReminder": {
    "$ref": "#/components/schemas/AgendaSendAppointmentReminderResult"
  },
  "agenda.appointments.updateAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.availability.getServicesAt": {
    "$ref": "#/components/schemas/AgendaGetServicesAtResult"
  },
  "agenda.availability.list": {
    "$ref": "#/components/schemas/AgendaSlotPage"
  },
  "agenda.bindings.createBinding": {
    "$ref": "#/components/schemas/AgendaCreateBindingResult"
  },
  "agenda.bindings.listBindings": {
    "$ref": "#/components/schemas/AgendaListBindingsResult"
  },
  "agenda.bindings.updateBinding": {
    "$ref": "#/components/schemas/AgendaUpdateBindingResult"
  },
  "agenda.blocks.createBlock": {
    "$ref": "#/components/schemas/AgendaCreateBlockResult"
  },
  "agenda.blocks.listBlocks": {
    "$ref": "#/components/schemas/AgendaListBlocksResult"
  },
  "agenda.blocks.releaseBlock": {
    "$ref": "#/components/schemas/AgendaReleaseBlockResult"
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
  "agenda.catalog.getCatalog": {
    "$ref": "#/components/schemas/AgendaGetCatalogResult"
  },
  "agenda.catalog.getCatalogRemovalCapabilities": {
    "$ref": "#/components/schemas/AgendaGetCatalogRemovalCapabilitiesResult"
  },
  "agenda.clientObservations.reportClientFailure": {
    "$ref": "#/components/schemas/Empty"
  },
  "agenda.firstAvailability.get": {
    "$ref": "#/components/schemas/AgendaFirstAvailability"
  },
  "agenda.holds.createHold": {
    "$ref": "#/components/schemas/AgendaCreateHoldResult"
  },
  "agenda.holds.releaseHold": {
    "$ref": "#/components/schemas/AgendaReleaseHoldResult"
  },
  "agenda.intake.getIntakeSettings": {
    "$ref": "#/components/schemas/AgendaGetIntakeSettingsResult"
  },
  "agenda.intake.saveIntakeSettings": {
    "$ref": "#/components/schemas/AgendaSaveIntakeSettingsResult"
  },
  "agenda.integrations.getArbolIntegration": {
    "$ref": "#/components/schemas/AgendaGetArbolIntegrationResult"
  },
  "agenda.integrations.saveArbolIntegration": {
    "$ref": "#/components/schemas/AgendaSaveArbolIntegrationResult"
  },
  "agenda.locations.createLocation": {
    "$ref": "#/components/schemas/AgendaLocation"
  },
  "agenda.locations.list": {
    "$ref": "#/components/schemas/AgendaLocationPage"
  },
  "agenda.locations.updateLocation": {
    "$ref": "#/components/schemas/AgendaLocation"
  },
  "agenda.nearestBookingSlots.list": {
    "$ref": "#/components/schemas/AgendaNearestSlotPage"
  },
  "agenda.notifications.deleteBrandingLogo": {
    "$ref": "#/components/schemas/AgendaDeleteBrandingLogoResult"
  },
  "agenda.notifications.getNotificationSettings": {
    "$ref": "#/components/schemas/AgendaGetNotificationSettingsResult"
  },
  "agenda.notifications.getPatientFollowupSettings": {
    "$ref": "#/components/schemas/AgendaGetPatientFollowupSettingsResult"
  },
  "agenda.notifications.listPatientFollowups": {
    "$ref": "#/components/schemas/AgendaPatientFollowupPage"
  },
  "agenda.notifications.listVisitSurveyResponses": {
    "$ref": "#/components/schemas/AgendaVisitSurveyResponsePage"
  },
  "agenda.notifications.saveNotificationSettings": {
    "$ref": "#/components/schemas/AgendaSaveNotificationSettingsResult"
  },
  "agenda.notifications.savePatientFollowupSettings": {
    "$ref": "#/components/schemas/AgendaSavePatientFollowupSettingsResult"
  },
  "agenda.notifications.sendTestNotification": {
    "$ref": "#/components/schemas/AgendaSendTestNotificationResult"
  },
  "agenda.offerings.create": {
    "$ref": "#/components/schemas/AgendaOffering"
  },
  "agenda.offerings.getOfferingRemoval": {
    "$ref": "#/components/schemas/AgendaGetOfferingRemovalResult"
  },
  "agenda.offerings.list": {
    "$ref": "#/components/schemas/AgendaOfferingPage"
  },
  "agenda.offerings.previewOfferingRemoval": {
    "$ref": "#/components/schemas/AgendaPreviewOfferingRemovalResult"
  },
  "agenda.offerings.removeOffering": {
    "$ref": "#/components/schemas/AgendaRemoveOfferingResult"
  },
  "agenda.offerings.startOfferingRemoval": {
    "$ref": "#/components/schemas/AgendaStartOfferingRemovalResult"
  },
  "agenda.offerings.update": {
    "$ref": "#/components/schemas/AgendaOffering"
  },
  "agenda.organization.getOrganization": {
    "$ref": "#/components/schemas/AgendaGetOrganizationResult"
  },
  "agenda.organization.saveOrganization": {
    "$ref": "#/components/schemas/AgendaSaveOrganizationResult"
  },
  "agenda.patientFiles.deletePatientFile": {
    "$ref": "#/components/schemas/AgendaDeletePatientFileResult"
  },
  "agenda.patientFollowupConsents.revokePatientFollowupConsent": {
    "$ref": "#/components/schemas/AgendaRevokePatientFollowupConsentResult"
  },
  "agenda.patientNotes.deletePatientNote": {
    "$ref": "#/components/schemas/AgendaDeletePatientNoteResult"
  },
  "agenda.patientRecalls.cancelPatientRecall": {
    "$ref": "#/components/schemas/AgendaCancelPatientRecallResult"
  },
  "agenda.patients.addPatientNote": {
    "$ref": "#/components/schemas/AgendaAddPatientNoteResult"
  },
  "agenda.patients.archivePatient": {
    "$ref": "#/components/schemas/AgendaArchivePatientResult"
  },
  "agenda.patients.createPatient": {
    "$ref": "#/components/schemas/AgendaCreatePatientResult"
  },
  "agenda.patients.createPatientRecall": {
    "$ref": "#/components/schemas/AgendaCreatePatientRecallResult"
  },
  "agenda.patients.getPatient": {
    "$ref": "#/components/schemas/AgendaGetPatientResult"
  },
  "agenda.patients.getPatientHistory": {
    "$ref": "#/components/schemas/AgendaGetPatientHistoryResult"
  },
  "agenda.patients.grantPatientFollowupConsent": {
    "$ref": "#/components/schemas/AgendaGrantPatientFollowupConsentResult"
  },
  "agenda.patients.listPatientFiles": {
    "$ref": "#/components/schemas/AgendaListPatientFilesResult"
  },
  "agenda.patients.listPatientFollowupConsents": {
    "$ref": "#/components/schemas/AgendaListPatientFollowupConsentsResult"
  },
  "agenda.patients.listPatientNotes": {
    "$ref": "#/components/schemas/AgendaListPatientNotesResult"
  },
  "agenda.patients.listPatientRecalls": {
    "$ref": "#/components/schemas/AgendaListPatientRecallsResult"
  },
  "agenda.patients.listPatients": {
    "$ref": "#/components/schemas/AgendaListPatientsResult"
  },
  "agenda.patients.restorePatient": {
    "$ref": "#/components/schemas/AgendaRestorePatientResult"
  },
  "agenda.patients.updatePatient": {
    "$ref": "#/components/schemas/AgendaUpdatePatientResult"
  },
  "agenda.payers.createPayers": {
    "$ref": "#/components/schemas/AgendaCreatePayersResult"
  },
  "agenda.payers.listPayers": {
    "$ref": "#/components/schemas/AgendaListPayersResult"
  },
  "agenda.payers.updatePayer": {
    "$ref": "#/components/schemas/AgendaUpdatePayerResult"
  },
  "agenda.profiles.createProfile": {
    "$ref": "#/components/schemas/AgendaCreateProfileResult"
  },
  "agenda.profiles.listProfiles": {
    "$ref": "#/components/schemas/AgendaListProfilesResult"
  },
  "agenda.profiles.publishProfileVersion": {
    "$ref": "#/components/schemas/AgendaPublishProfileVersionResult"
  },
  "agenda.profileVersions.getProfileVersion": {
    "$ref": "#/components/schemas/AgendaGetProfileVersionResult"
  },
  "agenda.reports.getAppointmentReport": {
    "$ref": "#/components/schemas/AgendaGetAppointmentReportResult"
  },
  "agenda.reports.getDailyAgendaReport": {
    "$ref": "#/components/schemas/AgendaGetDailyAgendaReportResult"
  },
  "agenda.reports.getReportSettings": {
    "$ref": "#/components/schemas/AgendaGetReportSettingsResult"
  },
  "agenda.reports.saveReportSettings": {
    "$ref": "#/components/schemas/AgendaSaveReportSettingsResult"
  },
  "agenda.reports.sendDailyReport": {
    "$ref": "#/components/schemas/AgendaSendDailyReportResult"
  },
  "agenda.resources.create": {
    "$ref": "#/components/schemas/AgendaResource"
  },
  "agenda.resources.getResourceRemoval": {
    "$ref": "#/components/schemas/AgendaGetResourceRemovalResult"
  },
  "agenda.resources.list": {
    "$ref": "#/components/schemas/AgendaResourcePage"
  },
  "agenda.resources.previewResourceRemoval": {
    "$ref": "#/components/schemas/AgendaPreviewResourceRemovalResult"
  },
  "agenda.resources.removeResource": {
    "$ref": "#/components/schemas/AgendaRemoveResourceResult"
  },
  "agenda.resources.startResourceRemoval": {
    "$ref": "#/components/schemas/AgendaStartResourceRemovalResult"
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
  "agenda.services.getServiceRemoval": {
    "$ref": "#/components/schemas/AgendaGetServiceRemovalResult"
  },
  "agenda.services.list": {
    "$ref": "#/components/schemas/AgendaServicePage"
  },
  "agenda.services.listFrequentServices": {
    "$ref": "#/components/schemas/AgendaListFrequentServicesResult"
  },
  "agenda.services.previewServiceRemoval": {
    "$ref": "#/components/schemas/AgendaPreviewServiceRemovalResult"
  },
  "agenda.services.removeService": {
    "$ref": "#/components/schemas/AgendaRemoveServiceResult"
  },
  "agenda.services.startServiceRemoval": {
    "$ref": "#/components/schemas/AgendaStartServiceRemovalResult"
  },
  "agenda.services.update": {
    "$ref": "#/components/schemas/AgendaService"
  },
  "agenda.session.getSession": {
    "$ref": "#/components/schemas/AgendaGetSessionResult"
  },
  "agenda.slotOffers.withdrawSlotOffer": {
    "$ref": "#/components/schemas/AgendaWithdrawSlotOfferResult"
  },
  "agenda.team.listPeople": {
    "$ref": "#/components/schemas/AgendaListPeopleResult"
  },
  "agenda.team.registerSelf": {
    "$ref": "#/components/schemas/AgendaRegisterSelfResult"
  },
  "agenda.team.setPersonAgenda": {
    "$ref": "#/components/schemas/AgendaSetPersonAgendaResult"
  },
  "agenda.waitlist.create": {
    "$ref": "#/components/schemas/AgendaWaitlistEntry"
  },
  "agenda.waitlist.createSlotOffer": {
    "$ref": "#/components/schemas/AgendaCreateSlotOfferResult"
  },
  "agenda.waitlist.join": {
    "$ref": "#/components/schemas/AgendaWaitlistEntry"
  },
  "agenda.waitlist.list": {
    "$ref": "#/components/schemas/AgendaWaitlistEntryPage"
  },
  "agenda.waitlist.listSlotOffers": {
    "$ref": "#/components/schemas/AgendaListSlotOffersResult"
  },
  "agenda.waitlist.update": {
    "$ref": "#/components/schemas/AgendaWaitlistEntry"
  },
  "amate.concepts.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateConcept"
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateConsultationSummary"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "amate.consultations.placeConsultationNote": {
    "$ref": "#/components/schemas/AmatePlacements"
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
  "amate.members.listMemberRoles": {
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmatePatient"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "amate.patients.update": {
    "$ref": "#/components/schemas/AmatePatient"
  },
  "amate.patientScans.createPatientScan": {
    "$ref": "#/components/schemas/AmatePatientReading"
  },
  "amate.profile.get": {
    "$ref": "#/components/schemas/AmateProfile"
  },
  "amate.profile.update": {
    "$ref": "#/components/schemas/AmateProfile"
  },
  "amate.recordings.connectRecording": {
    "$ref": "#/components/schemas/AmateRecordingStream"
  },
  "amate.recordings.createRecording": {
    "$ref": "#/components/schemas/AmateRecording"
  },
  "amate.recordings.delete": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "amate.recordings.finishRecording": {
    "$ref": "#/components/schemas/AmateRecording"
  },
  "amate.recordings.get": {
    "$ref": "#/components/schemas/AmateRecordingDetail"
  },
  "amate.recordings.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateRecording"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "amate.recordings.processRecording": {
    "$ref": "#/components/schemas/AmateProcessRecordingResult"
  },
  "amate.recordings.update": {
    "$ref": "#/components/schemas/AmateRecording"
  },
  "amate.roles.listRoles": {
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
  "amate.sites.create": {
    "$ref": "#/components/schemas/AmateSite"
  },
  "amate.sites.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateSite"
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateTemplateSummary"
    }
  },
  "amate.templates.update": {
    "$ref": "#/components/schemas/AmateTemplate"
  },
  "amate.templateVersions.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateTemplateVersionSummary"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "amate.terminologies.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AmateTerminologySummary"
    }
  },
  "integrations.adres.affiliations.lookup": {
    "$ref": "#/components/schemas/AdresAffiliationLookup"
  },
  "integrations.famisanar.affiliations.lookup": {
    "$ref": "#/components/schemas/FamisanarLookupAffiliationResult"
  },
  "integrations.famisanar.connections.getConnection": {
    "$ref": "#/components/schemas/FamisanarGetConnectionResult"
  },
  "integrations.famisanar.login.verifyLogin": {
    "$ref": "#/components/schemas/FamisanarVerifyLoginResult"
  },
  "integrations.oficlinic.appointmentContacts.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicAppointmentContact"
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicBookingProfessional"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.bookingRooms.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicBookingRoom"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.bookingSlots.search": {
    "$ref": "#/components/schemas/OficlinicBookingSlotSearch"
  },
  "integrations.oficlinic.catalogs.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicCatalogItem"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.clinicalExports.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicClinicalExportBatch"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.clinicalHistories.get": {
    "$ref": "#/components/schemas/OficlinicClinicalHistoryLookup"
  },
  "integrations.oficlinic.clinicalHistories.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicClinicalHistory"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.clinicalHistories.lookup": {
    "$ref": "#/components/schemas/OficlinicClinicalHistoryLookup"
  },
  "integrations.oficlinic.dailyRoster.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicDailyRosterAppointment"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.login.verifyLogin": {
    "$ref": "#/components/schemas/OficlinicVerifiedLogin"
  },
  "integrations.oficlinic.patients.correct": {
    "$ref": "#/components/schemas/OficlinicPatientUpdate"
  },
  "integrations.oficlinic.patients.create": {
    "$ref": "#/components/schemas/OficlinicPatientRegistration"
  },
  "integrations.oficlinic.patients.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicDirectoryPatient"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.patients.lookup": {
    "$ref": "#/components/schemas/OficlinicLookupPatientResult"
  },
  "integrations.oficlinic.payers.get": {
    "$ref": "#/components/schemas/OficlinicPayerDetail"
  },
  "integrations.oficlinic.payers.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicPayer"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.professionals.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicProfessional"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.services.search": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicServiceSearchResult"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.oficlinic.studies.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/OficlinicStudy"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.pijaos-salud.affiliations.lookup": {
    "$ref": "#/components/schemas/PijaosSaludLookupAffiliationResult"
  },
  "integrations.pijaos-salud.login.verifyLogin": {
    "$ref": "#/components/schemas/PijaosSaludVerifyLoginResult"
  },
  "integrations.policia-colombia.judicialRecords.lookup": {
    "$ref": "#/components/schemas/PoliciaColombiaJudicialRecord",
    "description": "A matching source document does not authenticate the bearer. A judicial statement describes pending matters as of its observation time."
  },
  "integrations.salud-total.affiliations.lookup": {
    "$ref": "#/components/schemas/SaludTotalAffiliationLookup"
  },
  "integrations.salud-total.authorizations.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/SaludTotalAuthorization"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.salud-total.authorizations.lookup": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/SaludTotalAuthorization"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.salud-total.filings.lookup": {
    "$ref": "#/components/schemas/SaludTotalRecordAvailability"
  },
  "integrations.salud-total.invoices.lookup": {
    "$ref": "#/components/schemas/SaludTotalInvoiceLookupResult"
  },
  "integrations.salud-total.login.verifyLogin": {
    "$ref": "#/components/schemas/SaludTotalVerifyLoginResult"
  },
  "integrations.salud-total.notices.count": {
    "$ref": "#/components/schemas/SaludTotalCountNoticesResult"
  },
  "integrations.sanitas.affiliations.lookup": {
    "$ref": "#/components/schemas/SanitasLookupAffiliationResult"
  },
  "integrations.sanitas.login.verifyLogin": {
    "$ref": "#/components/schemas/SanitasVerifyLoginResult"
  },
  "integrations.sisben.classifications.lookup": {
    "$ref": "#/components/schemas/SisbenLookupClassificationResult"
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
    "$ref": "#/components/schemas/NativeConnectionPage"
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
    "$ref": "#/components/schemas/NativeConnectionPage"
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/ManglarPatientPayer"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "manglar.patientRecord.list": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/ManglarRecordEntry"
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/ManglarTimelineEntry"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "manglar.queries.callsByOutcome": {
    "$ref": "#/components/schemas/ManglarCallsByOutcome"
  },
  "manglar.queries.complete": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/ManglarCompleteAnswer"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "manglar.queries.due": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/ManglarDueAnswer"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "manglar.queries.open": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/ManglarOpenAnswer"
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
  "raiz.agentBranches.createAgentBranch": {
    "$ref": "#/components/schemas/RaizAgentBranch"
  },
  "raiz.agentBranches.deleteAgentBranch": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "raiz.agentBranches.getAgentBranch": {
    "$ref": "#/components/schemas/RaizAgentBranch"
  },
  "raiz.agentBranches.listAgentBranches": {
    "$ref": "#/components/schemas/RaizAgentBranchPage"
  },
  "raiz.agentBranches.promoteAgentBranch": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.agentBranches.rebaseAgentBranch": {
    "$ref": "#/components/schemas/RaizAgentBranchRebase"
  },
  "raiz.agentBranches.updateAgentBranch": {
    "$ref": "#/components/schemas/RaizAgentBranch"
  },
  "raiz.agentBranches.withdrawAgentBranch": {
    "$ref": "#/components/schemas/RaizAgentBranchWithdrawal"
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
  "raiz.agents.publishAgent": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.agents.update": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.agentVersions.getAgentVersion": {
    "$ref": "#/components/schemas/RaizAgentVersion"
  },
  "raiz.agentVersions.listAgentVersions": {
    "$ref": "#/components/schemas/RaizAgentVersionPage"
  },
  "raiz.agentVersions.restoreAgentVersion": {
    "$ref": "#/components/schemas/RaizAgent"
  },
  "raiz.assignees.listAssignees": {
    "$ref": "#/components/schemas/RaizAssigneeList"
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
  "raiz.contacts.deleteContact": {
    "$ref": "#/components/schemas/DeletedObject"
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
  "raiz.contacts.mergeContacts": {
    "$ref": "#/components/schemas/RaizContact"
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
  "raiz.conversationViews.createConversationView": {
    "$ref": "#/components/schemas/RaizConversationView"
  },
  "raiz.conversationViews.deleteConversationView": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "raiz.conversationViews.getConversationView": {
    "$ref": "#/components/schemas/RaizConversationView"
  },
  "raiz.conversationViews.listConversationViews": {
    "$ref": "#/components/schemas/RaizConversationViewPage"
  },
  "raiz.conversationViews.updateConversationView": {
    "$ref": "#/components/schemas/RaizConversationView"
  },
  "raiz.definitions.create": {
    "$ref": "#/components/schemas/RaizDefinition"
  },
  "raiz.definitions.deleteDefinition": {
    "$ref": "#/components/schemas/DeletedObject"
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
  "raiz.files.deleteFile": {
    "$ref": "#/components/schemas/DeletedObject"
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
  "raiz.inboxSessions.createInboxSession": {
    "$ref": "#/components/schemas/RaizInboxSession"
  },
  "raiz.inboxSessions.deleteInboxSession": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "raiz.inboxSessions.renewInboxSession": {
    "$ref": "#/components/schemas/RaizRenewInboxSessionResult"
  },
  "raiz.knowledge.create": {
    "$ref": "#/components/schemas/RaizKnowledgeDocument"
  },
  "raiz.knowledge.deleteKnowledgeDocument": {
    "$ref": "#/components/schemas/DeletedObject"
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
  "raiz.mcpServers.authorizeMcpServer": {
    "$ref": "#/components/schemas/RaizAuthorizeMcpServerResult"
  },
  "raiz.mcpServers.completeMcpAuthorization": {
    "$ref": "#/components/schemas/RaizMcpServer"
  },
  "raiz.mcpServers.create": {
    "$ref": "#/components/schemas/RaizMcpServer"
  },
  "raiz.mcpServers.deleteMcpServer": {
    "$ref": "#/components/schemas/DeletedObject"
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
  "raiz.profiles.deleteProfile": {
    "$ref": "#/components/schemas/DeletedObject"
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
  "raiz.session.getSession": {
    "$ref": "#/components/schemas/RaizSession"
  },
  "raiz.suppressions.create": {
    "$ref": "#/components/schemas/RaizSuppression"
  },
  "raiz.suppressions.deleteSuppression": {
    "$ref": "#/components/schemas/DeletedObject"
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
  "raiz.templates.deleteTemplate": {
    "$ref": "#/components/schemas/DeletedObject"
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
  "raiz.whatsappTestSessions.deleteWhatsAppTestSession": {
    "$ref": "#/components/schemas/DeletedObject"
  },
  "raiz.whatsappTestSessions.get": {
    "$ref": "#/components/schemas/RaizWhatsAppTestSession"
  }
};
