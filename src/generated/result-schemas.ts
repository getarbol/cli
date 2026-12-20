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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaSlot"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "agenda.findNearestBookableSlots": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaSlot"
    },
    "description": "Earliest signed slots in global time order or grouped by offering, according to the requested grouping."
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaSlot"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "agenda.getFirstAvailable": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaSlot"
    },
    "description": "Earliest signed slots in global time order or grouped by offering, according to the requested grouping."
  },
  "agenda.listAgentLocations": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaLocation"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "agenda.listAgentPatientAppointments": {
    "$ref": "#/components/schemas/AgendaListAgentPatientAppointmentsResult"
  },
  "agenda.listAppointments": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaAppointment"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "agenda.listLocations": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaLocation"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "agenda.listOfferings": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaOffering"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "agenda.listResources": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaResource"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "agenda.listScheduleRules": {
    "type": "array",
    "items": {
      "type": "object",
      "required": [
        "date",
        "effectiveFrom",
        "effectiveTo",
        "endTime",
        "from",
        "id",
        "kind",
        "object",
        "resourceId",
        "schemaVersion",
        "startTime",
        "timezone",
        "to",
        "updatedAt",
        "version",
        "weekdays"
      ],
      "properties": {
        "date": {
          "anyOf": [
            {
              "type": "string",
              "format": "date"
            },
            {
              "type": "null"
            }
          ],
          "description": "Specific local calendar date for a dated band or closure; null for a weekly band."
        },
        "effectiveFrom": {
          "anyOf": [
            {
              "type": "string",
              "format": "date"
            },
            {
              "type": "null"
            }
          ],
          "description": "First local date on which this weekly band applies; null means no lower date bound."
        },
        "effectiveTo": {
          "anyOf": [
            {
              "type": "string",
              "format": "date"
            },
            {
              "type": "null"
            }
          ],
          "description": "Last local date on which this weekly band applies; null means no upper date bound."
        },
        "endTime": {
          "type": "string",
          "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d$",
          "deprecated": true,
          "description": "Deprecated: use `to`. Answered until 2027-01-28."
        },
        "from": {
          "type": "string",
          "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d$",
          "description": "Start of this local time band in HH:MM, interpreted in its resource’s timezone."
        },
        "id": {
          "type": "string",
          "description": "Stable sch-prefixed Scheduling record identifier; ownership is checked in the authenticated organization.",
          "pattern": "^sch_[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
        },
        "kind": {
          "anyOf": [
            {
              "type": "string",
              "const": "weekly"
            },
            {
              "type": "string",
              "const": "date_override"
            },
            {
              "type": "string",
              "const": "time_off"
            },
            {
              "type": "string",
              "const": "block"
            }
          ],
          "description": "Declared domain kind of this record or configuration element."
        },
        "object": {
          "type": "string",
          "const": "scheduling.schedule_rule",
          "description": "Stable resource discriminator identifying the response object kind."
        },
        "resourceId": {
          "type": "string",
          "description": "Stable srs-prefixed Scheduling record identifier; ownership is checked in the authenticated organization.",
          "pattern": "^srs_[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
        },
        "schemaVersion": {
          "type": "number",
          "const": 1,
          "description": "Format version of this resource contract, distinct from its persisted record version."
        },
        "startTime": {
          "type": "string",
          "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d$",
          "deprecated": true,
          "description": "Deprecated: use `from`. Answered until 2027-01-28."
        },
        "timezone": {
          "type": "string",
          "minLength": 1,
          "maxLength": 120,
          "description": "IANA timezone used to interpret local working hours, appointment dates and age eligibility."
        },
        "to": {
          "type": "string",
          "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d$",
          "description": "End of this local time band in HH:MM, interpreted in its resource’s timezone."
        },
        "updatedAt": {
          "type": "string",
          "format": "date-time",
          "description": "ISO 8601 instant with an explicit UTC or local offset; local-offset inputs are accepted."
        },
        "version": {
          "type": "integer",
          "exclusiveMinimum": 0,
          "description": "Persisted revision used to detect concurrent edits."
        },
        "weekdays": {
          "type": "array",
          "items": {
            "type": "integer",
            "minimum": 0,
            "maximum": 6
          },
          "maxItems": 7,
          "description": "Local weekdays on which a weekly band applies, numbered Sunday 0 through Saturday 6."
        }
      },
      "additionalProperties": false
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "agenda.listServices": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaService"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "agenda.listWaitlist": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaWaitlistEntry"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "agenda.replaceScheduleRules": {
    "type": "array",
    "items": {
      "type": "object",
      "required": [
        "date",
        "effectiveFrom",
        "effectiveTo",
        "endTime",
        "from",
        "id",
        "kind",
        "object",
        "resourceId",
        "schemaVersion",
        "startTime",
        "timezone",
        "to",
        "updatedAt",
        "version",
        "weekdays"
      ],
      "properties": {
        "date": {
          "anyOf": [
            {
              "type": "string",
              "format": "date"
            },
            {
              "type": "null"
            }
          ],
          "description": "Specific local calendar date for a dated band or closure; null for a weekly band."
        },
        "effectiveFrom": {
          "anyOf": [
            {
              "type": "string",
              "format": "date"
            },
            {
              "type": "null"
            }
          ],
          "description": "First local date on which this weekly band applies; null means no lower date bound."
        },
        "effectiveTo": {
          "anyOf": [
            {
              "type": "string",
              "format": "date"
            },
            {
              "type": "null"
            }
          ],
          "description": "Last local date on which this weekly band applies; null means no upper date bound."
        },
        "endTime": {
          "type": "string",
          "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d$",
          "deprecated": true,
          "description": "Deprecated: use `to`. Answered until 2027-01-28."
        },
        "from": {
          "type": "string",
          "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d$",
          "description": "Start of this local time band in HH:MM, interpreted in its resource’s timezone."
        },
        "id": {
          "type": "string",
          "description": "Stable sch-prefixed Scheduling record identifier; ownership is checked in the authenticated organization.",
          "pattern": "^sch_[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
        },
        "kind": {
          "anyOf": [
            {
              "type": "string",
              "const": "weekly"
            },
            {
              "type": "string",
              "const": "date_override"
            },
            {
              "type": "string",
              "const": "time_off"
            },
            {
              "type": "string",
              "const": "block"
            }
          ],
          "description": "Declared domain kind of this record or configuration element."
        },
        "object": {
          "type": "string",
          "const": "scheduling.schedule_rule",
          "description": "Stable resource discriminator identifying the response object kind."
        },
        "resourceId": {
          "type": "string",
          "description": "Stable srs-prefixed Scheduling record identifier; ownership is checked in the authenticated organization.",
          "pattern": "^srs_[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
        },
        "schemaVersion": {
          "type": "number",
          "const": 1,
          "description": "Format version of this resource contract, distinct from its persisted record version."
        },
        "startTime": {
          "type": "string",
          "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d$",
          "deprecated": true,
          "description": "Deprecated: use `from`. Answered until 2027-01-28."
        },
        "timezone": {
          "type": "string",
          "minLength": 1,
          "maxLength": 120,
          "description": "IANA timezone used to interpret local working hours, appointment dates and age eligibility."
        },
        "to": {
          "type": "string",
          "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d$",
          "description": "End of this local time band in HH:MM, interpreted in its resource’s timezone."
        },
        "updatedAt": {
          "type": "string",
          "format": "date-time",
          "description": "ISO 8601 instant with an explicit UTC or local offset; local-offset inputs are accepted."
        },
        "version": {
          "type": "integer",
          "exclusiveMinimum": 0,
          "description": "Persisted revision used to detect concurrent edits."
        },
        "weekdays": {
          "type": "array",
          "items": {
            "type": "integer",
            "minimum": 0,
            "maximum": 6
          },
          "maxItems": 7,
          "description": "Local weekdays on which a weekly band applies, numbered Sunday 0 through Saturday 6."
        }
      },
      "additionalProperties": false
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "agenda.rescheduleAgentAppointment": {
    "$ref": "#/components/schemas/AgendaBooking"
  },
  "agenda.rescheduleAppointment": {
    "$ref": "#/components/schemas/AgendaAppointment"
  },
  "agenda.searchAppointments": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaAppointment"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "agenda.searchBookableOfferings": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/AgendaBookableOffering"
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
  "integrations.axxa.lookupAuthorizations": {
    "$ref": "#/components/schemas/AxxaLookupAuthorizationsResult"
  },
  "integrations.axxa.lookupCoverage": {
    "$ref": "#/components/schemas/AxxaLookupCoverageResult"
  },
  "integrations.axxa.lookupEligibility": {
    "$ref": "#/components/schemas/AxxaLookupEligibilityResult"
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
    "type": "array",
    "items": {
      "type": "object",
      "required": [
        "id"
      ],
      "properties": {
        "id": {
          "type": "string",
          "pattern": "^[1-9][0-9]{0,14}$"
        },
        "key": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "name": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "category": {
          "anyOf": [
            {
              "type": "object",
              "required": [
                "id"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "pattern": "^[1-9][0-9]{0,14}$"
                },
                "name": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "label": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "value": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                }
              },
              "additionalProperties": false
            },
            {
              "type": "null"
            }
          ]
        },
        "active": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "null"
            }
          ]
        },
        "service": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "branchOffice": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "selfServiceEnabled": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "null"
            }
          ]
        },
        "selfServiceAllowCancel": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "null"
            }
          ]
        },
        "selfServiceAllowReschedule": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "null"
            }
          ]
        },
        "configId": {
          "anyOf": [
            {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,14}$"
            },
            {
              "type": "null"
            }
          ]
        }
      },
      "additionalProperties": false
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.gmedic.listAppointments": {
    "type": "array",
    "items": {
      "type": "object",
      "required": [
        "id"
      ],
      "properties": {
        "id": {
          "type": "string",
          "pattern": "^[1-9][0-9]{0,14}$"
        },
        "key": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "createdAt": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "creationDate": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ],
          "deprecated": true,
          "description": "Deprecated: use `createdAt`. Answered until 2027-01-28."
        },
        "updatedAt": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "modificationDate": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ],
          "deprecated": true,
          "description": "Deprecated: use `updatedAt`. Answered until 2027-01-28."
        },
        "title": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "description": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "allDay": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "null"
            }
          ]
        },
        "block": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "null"
            }
          ]
        },
        "readOnly": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "null"
            }
          ]
        },
        "startsAt": {
          "anyOf": [
            {
              "type": "string",
              "format": "date-time"
            },
            {
              "type": "null"
            }
          ]
        },
        "endsAt": {
          "anyOf": [
            {
              "type": "string",
              "format": "date-time"
            },
            {
              "type": "null"
            }
          ]
        },
        "startDate": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ],
          "deprecated": true,
          "description": "Deprecated: use `startsAt`. Answered until 2027-01-28."
        },
        "endDate": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ],
          "deprecated": true,
          "description": "Deprecated: use `endsAt`. Answered until 2027-01-28."
        },
        "desiredDate": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "opportunityIndicator": {
          "anyOf": [
            {
              "type": "integer",
              "minimum": -9007199254740991,
              "maximum": 9007199254740991
            },
            {
              "type": "null"
            }
          ]
        },
        "mainAttendantId": {
          "anyOf": [
            {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,14}$"
            },
            {
              "type": "null"
            }
          ]
        },
        "mainAttendantName": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "mainAttendantIdentification": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "mainAttendantDocumentType": {
          "anyOf": [
            {
              "type": "object",
              "required": [
                "id"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "pattern": "^[1-9][0-9]{0,14}$"
                },
                "name": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "label": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "value": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                }
              },
              "additionalProperties": false
            },
            {
              "type": "null"
            }
          ]
        },
        "mainAttendantPhone": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "mainAttendantMobile": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "mainAttendantEmail": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "appointmentColor": {
          "anyOf": [
            {
              "type": "object",
              "required": [
                "id"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "pattern": "^[1-9][0-9]{0,14}$"
                },
                "name": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "label": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "value": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                }
              },
              "additionalProperties": false
            },
            {
              "type": "null"
            }
          ]
        },
        "status": {
          "anyOf": [
            {
              "type": "object",
              "required": [
                "id"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "pattern": "^[1-9][0-9]{0,14}$"
                },
                "name": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "label": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "value": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                }
              },
              "additionalProperties": false
            },
            {
              "type": "null"
            }
          ]
        },
        "state": {
          "anyOf": [
            {
              "type": "object",
              "required": [
                "id"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "pattern": "^[1-9][0-9]{0,14}$"
                },
                "name": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "label": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "value": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                }
              },
              "additionalProperties": false
            },
            {
              "type": "null"
            }
          ],
          "deprecated": true,
          "description": "Deprecated: use `status`. Answered until 2027-01-28."
        },
        "rejectReason": {
          "anyOf": [
            {
              "type": "object",
              "required": [
                "id"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "pattern": "^[1-9][0-9]{0,14}$"
                },
                "name": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "label": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "value": {
                  "anyOf": [
                    {
                      "type": "string",
                      "maxLength": 20000
                    },
                    {
                      "type": "null"
                    }
                  ]
                }
              },
              "additionalProperties": false
            },
            {
              "type": "null"
            }
          ]
        },
        "modality": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000,
              "description": "How the appointment is attended, as gMedic names it. Known values: FACE_TO_FACE, VIRTUAL, HOME_VISIT and NOT_APPLICABLE; gMedic may answer others, so treat any other value as unknown."
            },
            {
              "type": "null"
            }
          ]
        },
        "videocallProvider": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "meetURL": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "agendaId": {
          "anyOf": [
            {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,14}$"
            },
            {
              "type": "null"
            }
          ]
        },
        "agendaName": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "selfServiceAllowCancel": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "null"
            }
          ]
        },
        "selfServiceAllowReschedule": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "null"
            }
          ]
        },
        "branchOffice": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "location": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "service": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "serviceId": {
          "anyOf": [
            {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,14}$"
            },
            {
              "type": "null"
            }
          ]
        },
        "authorization": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "medicalAuthorizationId": {
          "anyOf": [
            {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,14}$"
            },
            {
              "type": "null"
            }
          ]
        },
        "authorizationSessions": {
          "anyOf": [
            {
              "type": "integer",
              "minimum": 0,
              "maximum": 9007199254740991
            },
            {
              "type": "null"
            }
          ]
        },
        "currentSessions": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "entidad": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "invoice": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "userType": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "cupCode": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "cupName": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "mainDiagnosticCode": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "mainDiagnosticName": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "consultationPurposeId": {
          "anyOf": [
            {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,14}$"
            },
            {
              "type": "null"
            }
          ]
        },
        "consultationPurposeCode": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "consultationPurposeName": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "externalCauseId": {
          "anyOf": [
            {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,14}$"
            },
            {
              "type": "null"
            }
          ]
        },
        "externalCauseCode": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "externalCauseName": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "medicalServiceId": {
          "anyOf": [
            {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,14}$"
            },
            {
              "type": "null"
            }
          ]
        },
        "medicalServiceCode": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "medicalServiceName": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "servicesGroupId": {
          "anyOf": [
            {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,14}$"
            },
            {
              "type": "null"
            }
          ]
        },
        "servicesGroupCode": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "servicesGroupName": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "serviceModalityId": {
          "anyOf": [
            {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,14}$"
            },
            {
              "type": "null"
            }
          ]
        },
        "serviceModalityCode": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "serviceModalityName": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "viaEntryId": {
          "anyOf": [
            {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,14}$"
            },
            {
              "type": "null"
            }
          ]
        },
        "viaEntryCode": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "viaEntryName": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "userObjectId": {
          "anyOf": [
            {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,14}$"
            },
            {
              "type": "null"
            }
          ]
        },
        "personCreator": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ]
        },
        "date": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ],
          "deprecated": true,
          "description": "Deprecated: use `startsAt`. Answered until 2027-01-28."
        },
        "time": {
          "anyOf": [
            {
              "type": "string",
              "maxLength": 20000
            },
            {
              "type": "null"
            }
          ],
          "deprecated": true,
          "description": "Deprecated: use `startsAt`. Answered until 2027-01-28."
        }
      },
      "additionalProperties": false
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/SuraService"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.sura.listAuthorizations": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/SuraPatientAuthorization",
      "description": "One authorization SURA generated for the patient, and the provider it is directed to."
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.sura.listConnections": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/SuraNativeConnection"
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/VisoftAssignedAppointment"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.visoft.listClinics": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/VisoftClinic"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.visoft.listConnections": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/VisoftNativeConnection"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.visoft.listContracts": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/VisoftContract"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.visoft.listKeyGrants": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/VisoftConnectionKeyGrant"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.visoft.listProfessionals": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/VisoftProfessional"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.visoft.listServices": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/VisoftContractService"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "integrations.visoft.lookupAppointmentReceipt": {
    "type": "string",
    "contentEncoding": "base64",
    "description": "The PDF, unchanged, base64."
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
  "manglar.askMember": {
    "$ref": "#/components/schemas/ManglarMemberAnswer"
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
  "manglar.getSender": {
    "$ref": "#/components/schemas/ManglarGetSenderResult"
  },
  "manglar.listDefinitions": {
    "$ref": "#/components/schemas/ManglarDefinitionList"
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
  "manglar.takeCut": {
    "$ref": "#/components/schemas/ManglarCutReceipt"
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizAgentBranch"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listAgents": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizAgent"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listAgentVersions": {
    "type": "array",
    "items": {
      "type": "object",
      "required": [
        "agentId",
        "author",
        "authorId",
        "branchId",
        "contentSha256",
        "createdAt",
        "id",
        "kind",
        "parentVersionId",
        "version"
      ],
      "properties": {
        "agentId": {
          "type": "string",
          "description": "Agent id.",
          "examples": [
            "agt_01m45h8q2rf3t9w6y7z0b1c2d3"
          ],
          "pattern": "^agt_(?:[0-7][0-9a-hjkmnp-tv-z]{25}|(?:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|[a-f0-9]{32}))$"
        },
        "author": {
          "type": "string",
          "description": "Who published it: person, ai, system, import or provider."
        },
        "authorId": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ]
        },
        "branchId": {
          "anyOf": [
            {
              "type": "string",
              "examples": [
                "agb_01m45h8q2rf3t9w6y7z0b1c2d3"
              ],
              "pattern": "^agb_(?:[0-7][0-9a-hjkmnp-tv-z]{25}|(?:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|[a-f0-9]{32}))$",
              "description": "The branch it belongs to; null for a version of main published before branches existed."
            },
            {
              "type": "null"
            }
          ]
        },
        "contentSha256": {
          "type": "string",
          "description": "SHA-256 of its content: equal contents have equal hashes whatever their number."
        },
        "createdAt": {
          "type": "string",
          "description": "An instant in RFC 3339 format, in UTC.",
          "format": "date-time"
        },
        "id": {
          "type": "string",
          "description": "Agent version id: one published content of one of the Agent's branches.",
          "examples": [
            "agv_01m45h8q2rf3t9w6y7z0b1c2d3"
          ],
          "pattern": "^agv_(?:[0-7][0-9a-hjkmnp-tv-z]{25}|(?:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|[a-f0-9]{32}))$"
        },
        "kind": {
          "anyOf": [
            {
              "type": "string",
              "const": "publish"
            },
            {
              "type": "string",
              "const": "promote"
            },
            {
              "type": "string",
              "const": "restore"
            },
            {
              "type": "string",
              "const": "preview"
            }
          ],
          "description": "How the version came to be: a publication of the branch's changes, a candidate promoted into main, an earlier version restored, or a preview of unpublished work that only a trial runs."
        },
        "parentVersionId": {
          "anyOf": [
            {
              "type": "string",
              "description": "Agent version id: one published content of one of the Agent's branches.",
              "examples": [
                "agv_01m45h8q2rf3t9w6y7z0b1c2d3"
              ],
              "pattern": "^agv_(?:[0-7][0-9a-hjkmnp-tv-z]{25}|(?:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|[a-f0-9]{32}))$"
            },
            {
              "type": "null"
            }
          ]
        },
        "version": {
          "type": "integer",
          "description": "Its number, counted per Agent across its branches.",
          "minimum": 1
        }
      },
      "additionalProperties": false
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listAssignees": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizAssignee"
    },
    "description": "By name. An organization's team is a short list: all of it."
  },
  "raiz.listBulletins": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizBulletin"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listCampaigns": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizCampaign"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listChanges": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizChange"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listChannels": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizChannel"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listConnections": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizConnection"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listContacts": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizContact"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listConversations": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizConversation"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listConversationViews": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizConversationView"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listDefinitions": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizDefinition"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listEvalCases": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizEvalCase"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listFiles": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizFileRecord"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listKnowledgeDocuments": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizKnowledgeDocument"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listMcpServers": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizMcpServerSummary"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listModels": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizReplyModel"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listProfiles": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizProfile"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listSuppressions": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizSuppression"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listTasks": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizTask"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listTemplates": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizTemplate"
    },
    "description": "Items admitted by this resource contract within the verified organization."
  },
  "raiz.listVoices": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizVoice"
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/RaizKnowledgePassage"
    },
    "description": "Items admitted by this resource contract within the verified organization."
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
