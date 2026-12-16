# Permissions matrix

Generated from `src/lib/accessPolicy.ts` by `npm run docs:permissions`. Do not edit by hand.

Every endpoint not listed is refused (403).
Record-level rules (segregation of duties, such as "nobody approves their own request") are enforced
by the engines and are noted in the Rule column where they apply.

## Roles

- `ceo` — CEO
- `gm` — General Manager
- `salesManager` — Sales Manager
- `salesEngineer` — Sales Engineer
- `marketingManager` — Marketing Manager
- `presalesEngineer` — Estimation Engineer
- `technicalManager` — Technical Manager
- `projectManager` — Project Manager
- `accountant` — Accountant
- `procurementOfficer` — Procurement Officer
- `hrManager` — HR Manager
- `maintenanceEngineer` — Maintenance Engineer
- `technicalEngineer` — Site Engineer
- `procurementManager` — Procurement Manager
- `storekeeper` — Storekeeper
- `maintenanceManager` — Maintenance Manager
- `customerServiceAgent` — Customer Service Agent
- `technician` — Site Foreman
- `systemAdmin` — System Administrator
- `externalAuditor` — External Auditor

## Writes

### Writes: sales

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `sales.createLead` | roles — Leads are entered by Sales or Marketing staff | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.assignLeads` | roles — Only the Sales Manager assigns / reassigns leads |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.convertLeads` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.disqualifyLeads` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.moveDeal` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.reopenDeal` | sales:edit — Lost deals only, with a reason | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.requestLost` | sales:edit — With the reason; the deal stays in its stage until the Sales Manager decides | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.decideLost` | roles — Approves (the deal becomes Lost) or rejects with a comment |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.cancelQuotation` | sales:edit — Before the customer signs, with a reason; withdraws a pending approval and the signing link | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.updateDiscount` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.submitQuotations` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.reviewPaymentSchedule` | roles — Accounts reviews the payment schedule before GM approval |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `sales.proposeScheduleChange` | sales:edit — Sales proposes; Accounts → GM → customer approve | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.reviewScheduleChange` | roles — Accounts, then GM | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `sales.recordScheduleChangeConsent` | sales:edit — Documents the customer approval after GM | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.reviseQuotation` | sales:edit — Next version, approved again; before the customer signs. The replaced version is kept | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.approveQuotations` | roles — GM approves the quotation before it is sent | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.rejectQuotation` | roles | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `sales.sendContractLink` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.revokeContractLink` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.logVerbalAcceptance` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.requestStartException` | sales:edit — A signed contract not paid yet: management may allow the project to start | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.decideStartException` | roles — GM or CEO only, never whoever asked; the reason stays on record | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.convertToProject` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.createPartner` | sales:create | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.setPartnerStatus` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.updatePartner` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.createFollowUp` | sales:create | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.completeFollowUps` | sales:edit — Bulk close of open follow-ups; needs the outcome | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.updateFollowUp` | sales:edit — Open follow-ups only | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.closeFollowUp` | sales:edit — Needs the outcome | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.setLeadFollowUp` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.rateLead` | sales:edit — Grades a lead by hand, with the reason; empty goes back to its score | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.setTarget` | roles | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.reassignClients` | roles — Only the Sales Manager reassigns clients and their leads |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Writes: presales

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `presales.requestSurvey` | presales:create — Schedules the survey of a deal; converting a not-yet-converted lead also needs sales:edit (engine) | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.startBoq` | presales:create — Completed survey without a BOQ only | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.scheduleSurvey` | presales:edit — Schedules or reschedules the visit | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.cancelSurveyVisit` | presales:edit — Scheduled visits only, with a reason; the survey can be scheduled again | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.completeSurvey` | presales:edit | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.addSurveyAttachment` | presales:edit | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.saveBoq` | presales:edit | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.submitBoq` | presales:edit | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.approveBoq` | technical:approve — Technical Manager approves the BOQ | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.rejectBoq` | technical:approve — Technical Manager rejects with a reason | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.reopenBoq` | presales:edit — Only while its quotation is a draft being revised; it is approved and priced again | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.generateQuotation` | sales:edit | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.createSubmittal` | presales:create | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.setSubmittalStatus` | roles — Estimation submits and revises; only the Technical Manager approves or rejects, never their own (engine) | ✔ | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.createMaterial` | presales:create | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.updateMaterial` | presales:edit — Unit cost only from roles that see costs | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.cancelMaterialPriceChange` | presales:edit — PRE-02: a scheduled (future-dated) price change is cancelled before its date; roles that see costs | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.linkItem` | roles — PRE-03: links a catalog material to a store item (it takes the item code and shared fields), or unlinks it | ✔ | ✔ |  |  |  | ✔ |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `presales.createMaterialFromItem` | presales:create — PRE-03: the catalog material of an unlinked store item, with its code and shared fields | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.saveMaterialAlternatives` | roles — PRE-03: the approved alternatives of a catalog item, with who approved each and when | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.addSubmittalFile` | presales:edit — PDF, image or DWG / DXF up to 10 MB; not on an approved submittal | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Writes: marketing

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `marketing.createCampaign` | marketing:create | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.updateCampaign` | marketing:edit — Not a completed campaign; budget not below spend | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.setCampaignStatus` | marketing:edit | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.updateCampaignMetrics` | marketing:edit | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.testAdsIntegration` | roles — Saves the Meta Ads / Google Ads / Google Analytics account ID and tests access; CEO and GM view only |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `marketing.disconnectAdsIntegration` | roles |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `marketing.syncCampaignMetrics` | roles — Fills spend, impressions and clicks from a connected ads account; never creates leads |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `marketing.createPost` | marketing:create | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.setPostStatus` | marketing:edit | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.createDesignRequest` | marketing:create | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.setDesignStatus` | marketing:edit | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.updatePost` | marketing:edit — Posts not published yet | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.deletePost` | marketing:delete — Posts not published yet; a published post stays on record | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.updateDesignRequest` | marketing:edit — Until delivered | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.cancelDesignRequest` | marketing:edit — Withdraws a request the designer has not started (open) | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Writes: clients

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `clients.update` | sales:edit — Phone and email stay unique; a company needs an email | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Writes: workflow

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `workflow.advance` | roles — Demo shortcut; it never skips a review that belongs to another role | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Writes: projects

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `projects.register` | projects:create | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.reschedulePhase` | projects:edit — With a reason; a big move, or one that moves the end, waits for approval once work started | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.reviewSchedule` | roles — Technical Manager, then the GM when the project's end moves; never one's own change | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.setMaterialPlan` | roles — Which phase needs each BOQ item, and how long its supplier takes | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.addMilestone` | projects:edit | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.toggleMilestone` | projects:edit | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.updateMilestone` | projects:edit | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.removeMilestone` | projects:edit — Open milestones only; a completed one stays on record | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.updateDetails` | projects:edit — Title, planned dates and Project Manager; value and BOQ change by variation | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.setAreaProgress` | technical:edit — Site team logs executed quantities | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `projects.reviewProgress` | projects:approve — Project Manager accepts progress | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.reviewQc` | technical:approve — Technical Manager approves QC | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.createVariation` | projects:edit | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.updateVariation` | projects:edit | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.reviewVariation` | roles — Approver order per variation type | ✔ | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `projects.setStatus` | projects:edit | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.reviseEstimate` | projects:edit — Changes the forecast with a reason; the baseline stays frozen | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.addLog` | projects:edit | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.addIssue` | projects:edit | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.setIssueStatus` | projects:edit | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.addDocument` | projects:edit | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.proposeTeam` | roles — Project Manager assigns the team; HR never assigns technicians | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.decideTeam` | roles — Technical Manager approves the technical assignment (never own proposal) |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.submitBaseline` | roles — PRJ-02: the planner (the project's PM) submits the baseline for the Technical Manager's approval | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.reviewBaseline` | roles — PRJ-02: approves (freezes) or rejects with a reason; never one's own submission | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.requestEarlyProcurement` | roles — PRJ-02: material before the baseline is approved: BOQ items, quantities, optional value limit and reason | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.reviewEarlyProcurement` | roles — PRJ-02: the baseline approver decides the exception; never one's own request | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.setDelayRecord` | projects:edit — PM or Technical Manager records cause, owner and corrective action | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.submitLabor` | roles — Labour timesheet: PM, Technical Manager or site engineer / supervisor logs hours; refused while the team awaits approval | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |
| `projects.reviewLabor` | roles — PM approves (posts to project cost and ledger) or rejects with a reason; never hours they logged | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.sendHandoverLink` | projects:edit — The customer signs the certificate on the public link | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |

### Writes: technical

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `technical.createTask` | technical:create | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |
| `technical.moveTask` | technical:edit | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.updateTask` | technical:edit — Assignee, priority, dates and links; the planned finish stays as the baseline | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.addReport` | technical:edit | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.reviewReport` | roles — Approves a site report or returns it with a reason; never one's own | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `technical.setCheckItem` | technical:edit | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.addSnag` | technical:edit | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.setSnagStatus` | technical:edit | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.updateSnag` | technical:edit | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.addCheckItem` | technical:edit — A new test sends an earlier testing approval back to pending | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.checkIn` | technical:edit | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.checkOut` | technical:edit | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.correctVisit` | technical:edit — Own visit, or anyone’s by the Technical Manager / PM / CEO / GM; with a reason, old times kept | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.createMaterialRequest` | technical:create — Engineers request materials; they never see stock | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |
| `technical.saveMaterialKits` | roles — Requests already raised keep their own lines | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `technical.saveSrfForms` | roles — SRF-03: a changed form gets the next version; requests already raised keep theirs | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `technical.confirmMaterialIssue` | roles — The site team confirms what arrived; never whoever issued it | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |

### Writes: procurement

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `procurement.decideMaterialRequests` | roles — Never own request; the PM only his projects, and never more than the BOQ needs | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `procurement.cancelMaterialRequest` | roles — Before the shortage is ordered; frees what was reserved | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `procurement.proposeMaterialSubstitute` | roles — PRJ-05: whoever raised the request or the store proposes a substitute item with its reason; nothing issued or ordered yet | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  | ✔ | ✔ |  | ✔ | ✔ |  |  |  |  |
| `procurement.decideMaterialSubstitute` | roles — PRJ-05: whoever decides the request; never the requester or the proposer. The BOQ use stays on the original line | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  |  |
| `procurement.consolidateMaterialLines` | roles — PRJ-05: lines of one item from several requests into one purchase request, split by project | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `procurement.decideOperations` | procurement:approve — Procurement Manager approves (never own request) | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.decidePurchaseRequests` | procurement:approve — Procurement Manager approves (never own request) | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.submitPurchaseRequest` | procurement:edit — Sends a draft (e.g. minimum-stock) PR for approval | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.reopenPurchaseRequest` | procurement:edit | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.addSupplier` | procurement:create | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.updateSupplier` | procurement:edit — New bank details wait for verification (decideSupplierBank) | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.decideSupplier` | roles — A new supplier is used only once approved; never by whoever added it. Estimation approves a material supplier technically first | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.decideSupplierBank` | roles — Maker-checker: Accounts or the GM / CEO verify a supplier's new bank details; never whoever entered them | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `procurement.addSupplierAccount` | procurement:edit — Another bank account; paid only once verified (decideSupplierAccount) | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.decideSupplierAccount` | roles — Maker-checker: Accounts or the GM / CEO verify a supplier's bank account; never whoever entered it | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `procurement.makeSupplierAccountPrimary` | procurement:edit — Only a verified account becomes the one paid | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.removeSupplierAccount` | procurement:edit | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.addSupplierDocument` | procurement:edit | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.removeSupplierDocument` | procurement:edit | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.setSupplierPrice` | procurement:edit — The price it replaces is kept in the history of the item | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.createPurchaseRequest` | procurement:create — Manual request, project optional; pending for the Procurement Manager (never own request) | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.updatePurchaseOrder` | procurement:edit — New expected delivery date | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.cancelPurchaseOrder` | procurement:edit — Only before any receipt or supplier bill | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.closePurchaseOrderShort` | procurement:edit — Partly received order: cancels the rest, reason required; refused while more than what arrived is billed | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.setPurchaseOrderAllocations` | procurement:edit — PRC-01: splits order lines across projects, cost centres and stock, adding up to each line; only before the line arrives | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.createRfq` | procurement:edit | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.collectQuotes` | procurement:edit | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.awardRfq` | procurement:edit | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.splitAwardRfq` | procurement:edit — One RFQ awarded to several suppliers, an order each; together exactly what is to buy | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.orderDirect` | procurement:edit — Without an RFQ, reason required: direct up to the limit, or an emergency the GM or CEO approves | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.setDirectToSite` | procurement:edit | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.confirmSiteReceipt` | technical:edit — Site team confirms physical receipt, no store rights | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `procurement.decidePurchaseOrders` | procurement:approve | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.decideMaterialApprovals` | technical:approve — Technical Manager approves delivered material | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Writes: store

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `store.receive` | roles — Storekeeper receives (never the procurement officer who ordered, nor whoever raised or approved the order) | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |
| `store.allocate` | roles — Storekeeper issues received stock to its project | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |
| `store.stockOut` | roles — Not for a project: waits for the Procurement Manager | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |
| `store.createWarehouse` | roles | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `store.updateWarehouse` | roles — Closed only when empty | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `store.returnToStock` | roles — Creates a return request; the Procurement Manager approves it | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |
| `store.decideStockReturn` | procurement:approve — Procurement Manager approves stock returns | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `store.createItem` | procurement:create | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `store.updateItem` | procurement:edit — Details only; balances change by transfer or an approved count | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `store.createItemFromMaterial` | procurement:create — PRE-03: the store item of an unlinked catalog material, with its code and shared fields | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `store.transfer` | roles — Stock movement between warehouses | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |
| `store.receiveTransfer` | roles — The target receives what arrived; a difference waits for approval as a count | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |
| `store.startCount` | roles — Full, cycle (chosen items) or blind (books hidden until submitted) | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |
| `store.recordCount` | roles | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |
| `store.submitCount` | roles — Each difference waits for approval | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |
| `store.scrapRemnant` | roles — A remnant too short to use; waits for approval as a count | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |
| `store.requestReservationMove` | roles — Reserved stock asked for another project's request | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.decideReservationMove` | roles — Never own request; the first project buys it again | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `store.pick` | roles — Reserved material picked, ready to hand over | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |
| `store.requestAdjustment` | roles — Stock count; nothing moves until approved | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |
| `store.decideAdjustment` | procurement:approve — Procurement Manager approves stock counts (never own count); posts the gain or loss at unit cost | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `store.requestSupplierReturn` | roles — Received goods back to the supplier, reason required; nothing moves until approved | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.decideSupplierReturn` | procurement:approve — Procurement Manager approves (never own request): stock and the order drop, a debit note lowers the bill | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |

### Writes: finance

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `finance.createInvoice` | finance:create | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.shareInvoice` | roles — A link to one issued invoice, shared by hand on WhatsApp; nothing is sent | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.revokeInvoiceShare` | roles — Closes the invoice link at once | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.decideInvoices` | finance:approve | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.updateInvoice` | finance:edit — Draft invoices only (awaiting approval): due date and VAT treatment | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.issueTaxInvoice` | finance:create — The tax invoice of a proforma; waits for approval and posts nothing yet | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.issueCreditNote` | finance:approve — Credit note on an issued invoice, with a reason; it waits for approval and changes nothing yet | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.decideCreditNote` | finance:approve — Maker-checker: never the maker; approved, it lowers the invoice and posts a sale reversal | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.requestCreditNote` | roles — Sales ask Accounts for a credit note on their clients' invoices; nothing changes yet | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `finance.answerCreditRequest` | roles — Accepting issues the credit note, which waits for its own approval |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.submitEInvoice` | roles — INT-05: sends it to the e-invoicing service provider once, when ready and the integration is connected |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.voidInvoice` | roles — Issued invoice with nothing received or waiting, reason required; the ledger reverses the posting and it is kept |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.setRetention` | finance:edit — Retention held by the client (up to 20% of the total) and its release date; not due or overdue until released | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.releaseRetention` | finance:edit — The held retention falls due and joins the balance owed now | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.raiseDispute` | finance:edit — Client dispute on an issued invoice, with a reason; shown apart in collections | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.resolveDispute` | finance:edit — Records how an open dispute was settled | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.requestWriteOff` | finance:edit — Write-off of the whole uncollectable balance, with a reason; it waits for another person and changes nothing yet | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.decideWriteOff` | finance:approve — Maker-checker: never the requester; approved, the balance is settled to bad debts and the invoice is written off | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.setCreditTerms` | roles — ACC-07: a customer's credit limit and payment terms (empty: no limit, Settings terms) | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.setCreditHold` | roles — ACC-07: puts a customer on credit hold by hand, or takes it off, with a reason | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.overrideCreditHold` | roles — ACC-07: the GM lets one new contract or invoice through for a customer on hold (or, with amount, past its limit), with a reason | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `finance.addPaymentPromise` | roles — ACC-07: the customer's promise to pay an overdue invoice (date, amount, note); kept or broken follows the receipts | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.postProvision` | roles — ACC-07: posts today's doubtful-debt provision; the one it replaces is reversed | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.reverseProvision` | roles — ACC-07: reverses a posted doubtful-debt provision, with a reason | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.createBill` | finance:create — Supplier invoice, for a purchase order or on its own, with its VAT treatment | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.acceptBillMatch` | roles — An invoice that does not match its order may be paid, with a reason; never whoever entered it | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `finance.setBillLines` | finance:edit — PRC-05: the invoice lines against its order lines, matched line by line; nothing paid or requested; an earlier acceptance lapses | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.updateBill` | finance:edit — Manual bills with nothing paid or requested; the ledger re-posts the bill | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.voidBill` | roles — No executed or pending payment, reason required; the ledger reverses the posting and the bill is kept |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.recordPayment` | finance:create — Manual payment needs uploaded proof | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.verifyPayment` | finance:approve — Confirms a manual payment; never whoever recorded it | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.failPayment` | finance:approve | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.allocatePayment` | finance:approve — Puts part of a customer advance on an issued invoice; no cash moves | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.reverseAllocation` | roles — Takes part of an advance back off an invoice, with a reason; never who put it there | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `finance.moveCheque` | finance:approve — A cheque was deposited or bounced | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.refundPayment` | finance:approve — Asks to refund a verified receipt, with a reason; it waits for the GM and changes nothing yet | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.decideRefund` | roles — Maker-checker: never the requester; approved, the receipt is refunded and the invoice balance reopens | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `finance.requestBillPayment` | finance:create | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.decidePayments` | roles — GM approves every outgoing payment | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `finance.executePayment` | roles — Accounts executes an approved payment and attaches proof |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.createPaymentFile` | roles — INT-03: Accounts exports approved supplier payments as a bank payment file |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.addPetty` | finance:create | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.updatePetty` | finance:edit — Claims still waiting for approval | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.decidePetty` | finance:approve | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.requestAdvance` | roles — ACC-06: a cash advance for oneself (Accounts, CEO and GM: for anyone); not while one of theirs is overdue | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `finance.decideAdvances` | finance:approve — Never the employee or whoever asked for it; approval limits apply | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.issueAdvance` | roles — Dr employee advances / Cr petty cash, cash or bank; not the employee, asker or approver |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.settleAdvance` | roles — Receipts and/or cash returned, up to what is outstanding: the employee or Accounts | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `finance.reviewSettlement` | roles — Accepting posts the expenses and the cash returned; never the employee or who entered it |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.closeAdvance` | roles — Clearance once nothing is outstanding |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.submitClaim` | roles — ACC-06: a claim for what one paid, with the receipts (Accounts, CEO and GM: for anyone) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `finance.decideClaims` | finance:approve — Never the employee or whoever entered it; approval limits apply | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.payClaim` | roles — Reimburses an approved claim; not the employee, who entered it or the approver |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.advancePayroll` | roles — HR submits the payroll run, Accounts reviews it, then the GM / CEO approve it (never their own line) | ✔ | ✔ |  |  |  |  |  |  | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |
| `finance.returnPayroll` | roles — Sends a payroll run back to HR with the reason: Accounts while reviewing, the GM / CEO instead of approving | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.payPayroll` | roles — Accounts pays an approved run by WPS, bank transfer or manual, with date, reference and proof |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.addPayrollPayment` | roles — Pays what an approved run still owes by one method, with the proof |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.clearPayrollCheque` | roles — A payroll cheque cleared or bounced |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.closePayroll` | roles — Closes a run paid in full; never who paid it | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Writes: accounting

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `accounting.createAccount` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.renameAccount` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.setAccountActive` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.setAccountCorporateTax` | roles — UAE-02: share of an expense account that is not deductible for Corporate Tax (0-100%) |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.deleteAccount` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.createEntry` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.importEntries` | roles — Entries read from an Excel sheet, saved as drafts, all or none; one already in the books is refused |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.updateEntry` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.deleteEntry` | roles — Drafts only; posted entries are reversed |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.postEntry` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.reverseEntry` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.requestPeriodClose` | roles — Asks to close a month, with a note on every open point |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.closePeriod` | roles — Closes the month the Accountant asked for, or sends it back; never who asked | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.closeYear` | roles — Moves a closed year to retained earnings, once | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.setAccountStatement` | roles — Where an expense account shows on the profit and loss |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.setAccountUsage` | roles — T-38: how an account the system never posts to is used (by journal) or why it stays unused |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.reopenPeriod` | roles | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.importStatement` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.autoMatch` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.matchLine` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.unmatchLine` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.postBankItem` | roles — Bank charge, bank interest, or an unknown deposit, which waits on the suspense account |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.finalizeStatement` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.updateSettings` | roles |  | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.addExchangeRate` | roles — NFR-02: AED per unit of a foreign currency from a date; never edited, a newer rate takes over |  | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.setFixedAsset` | roles — Residual value, useful life and start of straight-line depreciation; the cost changes only by an approved addition or impairment |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.requestAssetChange` | roles — Addition to the cost or impairment, with a reason; it waits for management and posts nothing yet |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.decideAssetChange` | roles — Maker-checker: never whoever asked; approved, it posts to the ledger | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.runDepreciation` | roles — Monthly run: Dr depreciation / Cr accumulated depreciation, once per asset per month; refused in a closed period |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.registerFixedAsset` | roles — New asset: Dr asset (+ input VAT) / Cr bank, cash or a new supplier bill, or reclassifies an existing bill |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.disposeFixedAsset` | roles — Sale or write-off: removes cost and accumulated depreciation, posts proceeds (+ output VAT) and the gain or loss |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.createBankAccount` | roles |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.updateBankAccount` | roles — The main account stays in use; another closes only at a zero balance |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.transferBetweenBanks` | roles — Between the company’s own accounts; never income |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.topUpPettyCash` | roles — Dr petty cash / Cr bank or cash on hand |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.deleteStatement` | roles — Open statements with no matched line only |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.createBudget` | roles — ACC-01: a draft budget line, twelve monthly amounts or one annual amount split evenly; one per year, account and cost centre |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.updateBudget` | roles — ACC-01: corrects a draft or sent-back line (it becomes a draft again); an approved line is fixed |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.deleteBudget` | roles — ACC-01: drafts and sent-back lines only |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.decideBudgets` | roles — ACC-01: maker-checker: the GM or CEO approves draft budget lines or sends them back with a reason, never a line they prepared | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Writes: hr

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `hr.hire` | roles |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.createDepartment` | roles — ROL-02: a department or sub-department; a top one names the base department whose permissions apply |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.updateDepartment` | roles — ROL-02: names, parent, head, open or closed; the ten base departments stay at the top and open; a department with staff is not closed |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.createJobTitle` | roles — ROL-02: a job title in an open department, with an optional grade |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.updateJobTitle` | roles — ROL-02: names, department, grade, open or closed |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.importAttendance` | roles — Only HR records or corrects attendance |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.correctAttendance` | roles — HR corrects a recorded day with a reason (the GM / CEO for HR's own days); the original is kept and audited | ✔ | ✔ |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.decideAttendanceDeductions` | roles — HR decides the pay deduction of late and absent days (the GM / CEO for HR's own days) | ✔ | ✔ |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.moveCandidate` | roles |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.addCandidate` | roles |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.updateCandidate` | roles — Candidate details, rating and notes |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.updateEmployee` | roles — Personal and job data (not the salary account); audited |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.setSalaryAccount` | roles — The salary bank account (IBAN); recent sign-in; a change to one on file waits for Accounts |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.saveDocument` | roles — Employee documents are HR only: add, renew or replace the scan |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.issueLetter` | roles — HR letters from the employee record (salary and experience certificates, NOC, warning, end-of-service settlement, leave and clearance forms); numbered and kept as issued |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.addTraining` | roles |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.adjustPayroll` | roles — Per-employee allowances, overtime and deductions on a draft payroll run, with a note; audited |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.requestLeave` | roles — Any employee, for themselves (HR may enter for anyone) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.decideLeave` | roles — Department manager, then HR (final) | ✔ | ✔ | ✔ |  | ✔ |  | ✔ | ✔ | ✔ |  | ✔ |  |  | ✔ |  | ✔ |  |  |  |  |
| `hr.setSalary` | roles — Proposes a salary change; the GM or CEO approves it |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.setPayPolicy` | roles — The pay rules; nothing here is the law, HR confirms them | ✔ | ✔ |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.decideSalaryChange` | roles — Approves a salary change; never one's own or one they proposed | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `hr.setLeaving` | roles — The last working day; the final settlement pays that month |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.addDeduction` | roles — With evidence; taken only once approved |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.decideDeduction` | roles — Approves a deduction or answers a dispute; never one's own or one they recorded | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `hr.reverseDeduction` | roles — What payroll already took is paid back in the next run | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `hr.addLoan` | roles — For an employee, while loans are on |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.decideLoan` | roles — Approves a loan or its new schedule; never one's own or one they asked for | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `hr.disburseLoan` | roles — Pays an approved loan out, once |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `hr.repayLoan` | roles — A repayment outside payroll |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `hr.rescheduleLoan` | roles — Asks for a new monthly installment; approved like the loan |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.answerDeduction` | roles — One's own deduction: seen, or disputed with the reason | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.requestLoan` | roles — For oneself, while loans are on | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.createPayrollRun` | roles — An exception, bonus, back-pay or final settlement run |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.updatePayrollRun` | roles — While a draft |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.cancelPayrollRun` | roles — While a draft |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.setTimePolicy` | roles — The attendance, leave and overtime rules; nothing here is the law, HR confirms them | ✔ | ✔ |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.setShift` | roles — The shift an employee works, from a day on |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.adjustLeaveBalance` | roles — Adds or takes leave days with the reason; never one's own |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.requestAttendance` | roles — One's own day: the times they were there | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.decideAttendanceRequest` | roles — HR (the GM / CEO for HR's own days); never one's own | ✔ | ✔ |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.requestOvertime` | roles — Any employee, for themselves (HR may enter for anyone) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.decideOvertime` | roles — HR (the GM / CEO for HR's own hours); never one's own | ✔ | ✔ |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.saveVehicle` | roles — Plate, licence, insurance, service and mileage |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.handOverVehicle` | roles — To a driver, with its mileage and condition |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.takeBackVehicle` | roles — From its driver, with its mileage and condition |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.addViolation` | roles — A fine or damage case, with its evidence |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.decideViolation` | roles — Who pays; never whoever recorded it nor its driver | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `hr.recoverViolation` | roles — Asks for the employee's part as a deduction, approved like any other; once |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.payViolation` | roles — What the company paid the authority |  |  |  |  |  |  |  |  | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.completeEvaluation` | roles |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.completeTraining` | roles |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.assignAsset` | roles — Not a retired asset |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.returnAsset` | roles |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.updateTraining` | roles — Planned courses only; completed training stays as recorded |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.deleteTraining` | roles — Planned courses only |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.addAsset` | roles — Asset register: equipment handed to staff; serial numbers stay unique |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.updateAsset` | roles — Details only; holder changes by assign / return |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.retireAsset` | roles — Returned (unassigned) assets only, with a reason; kept in the register |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.cancelLeave` | roles — Own request only (HR for anyone): pending, or approved and not started; approved days go back to the balance | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |

### Writes: service

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `service.replaceDevice` | roles — The old device keeps its history; the new one carries on the warranty | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |
| `service.registerDevice` | roles — Confirmed installation, with the real serial number | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  | ✔ | ✔ |  |  | ✔ |  | ✔ |  |  |
| `service.createTicket` | maintenance:create — Customer Service / maintenance staff open tickets manually | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.assignTicket` | roles — Maintenance Manager sets priority and assigns |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |
| `service.startVisit` | maintenance:edit | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.closeTicket` | maintenance:edit — Technician marks resolved; it is not closed yet | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.confirmTicketClosure` | roles — Customer Service confirms with the customer, then closes |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ | ✔ |  |  |  |
| `service.createTicketFromCall` | roles — Approved AI call review | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ | ✔ |  |  |  |
| `service.rateTicket` | maintenance:edit | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.createAmc` | maintenance:create | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.renewAmc` | maintenance:edit | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.updateTicket` | maintenance:edit — Before it is resolved; only the Maintenance Manager changes priority | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.addTicketNote` | maintenance:edit — Comments; a visit report only by the assigned technician or the Maintenance Manager | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.updateAmc` | maintenance:edit — Current term before renewal; value only while its invoice awaits approval | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.schedulePreventiveVisit` | maintenance:edit — Inside an AMC term, today or later | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.reschedulePreventiveVisit` | maintenance:edit — Scheduled visits only; a new day needs a reason | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.createWarrantyClaim` | maintenance:edit — Device still under the manufacturer warranty | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.decideWarrantyClaim` | roles — Records the supplier answer on a warranty claim |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |
| `service.completeVisit` | maintenance:edit — With the visit report and the customer’s signature | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.reviewVisitReport` | roles — Approves a visit report or returns it with a reason; never one's own | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |
| `service.setTicketQuote` | roles — The price of work no warranty or contract covers | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ | ✔ |  |  |  |
| `service.decideTicketQuote` | roles — Approves the price of uncovered work; never whoever prepared it | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `service.answerTicketQuote` | roles — The customer's answer and how it was given; accepting raises the invoice |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ | ✔ |  |  |  |
| `service.waiveTicketQuote` | roles — Not charging for uncovered work, with the reason | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |
| `service.cancelTicket` | roles — Before it is resolved, with a reason; closes without a fix |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ | ✔ |  |  |  |
| `service.reopenTicket` | roles — Resolved or closed tickets, with a reason; the SLA restarts |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ | ✔ |  |  |  |
| `service.cancelAmc` | roles — With a reason and an effective date (today or later, in the current term); later visits are dropped | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |
| `service.requestParts` | roles — The assigned engineer or the Maintenance Manager, on open work |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |
| `service.decideParts` | roles — Approves parts for a ticket or a visit; never one's own request | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |
| `service.confirmParts` | roles — Confirms the parts the store handed over; a shortage needs a note |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ |  |  |  |  |
| `service.addCost` | roles — Labour or transport spent on a ticket or a visit | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |
| `service.removeCost` | roles — A cost recorded by mistake | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |

### Writes: insights

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `insights.saveReport` | roles | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.logExport` | roles — SEC-05: every export (table, dashboard, printed document) is logged for whoever made it | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.setNotificationPrefs` | roles — Own account only: kinds shown in the app (approvals cannot be muted) and kinds also emailed | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.markNotificationsRead` | roles — Own notifications | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.subscribePush` | roles — INT-01: own account only: this browser's push subscription | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.unsubscribePush` | roles — INT-01: own browsers only | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.reportError` | roles — T-06: a page that failed in the browser, for the log | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.updateReport` | roles — Rename a saved report or replace its layout | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.deleteReport` | roles | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.saveReportSchedule` | roles — A report the person may read, to staff who may read it | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.updateReportSchedule` | roles — Own schedules; CEO / GM any | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.deleteReportSchedule` | roles — Own schedules; CEO / GM any | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.dryRunImport` | roles — Legacy data migration (System Admin), or adding rows to a table from its page: the Sales Manager customers and contractors / consultants, Procurement suppliers and items, HR employees, vehicles and leave balances, Marketing campaigns, Maintenance AMC contracts and closed tickets, the Project Manager projects, Estimation the catalog price list (updates prices), Procurement opening stock, the Accountant the chart, trial balance, open invoices and bills, fixed assets, payment schedules and opening balances (another Accountant approves); preview, dedupe and reject report | ✔ | ✔ | ✔ |  | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |  | ✔ |  | ✔ |  |  | ✔ |  |
| `insights.applyImport` | roles — Applies a saved preview once; whoever is not the System Admin only adds records; opening balances only go to the Accountant for approval | ✔ | ✔ | ✔ |  | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |  | ✔ |  | ✔ |  |  | ✔ |  |
| `insights.setSequencePrefix` | roles — Prefix, digits and yearly reset of a document sequence; prefixes unique; numbers carry on | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setTaxRate` | roles | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setAppSettings` | roles — Business hours, UAE working days, SLA hours, public holidays and the AMC visit default | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setFeatureToggles` | roles — Settings › Features: switches for the features the approved requirements keep off (branches, gateway, SMS, devices, maps…) | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setPaymentSchedule` | roles — Default installments of new quotations, each above 0%, totalling 100% | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setAutomation` | roles — Reminder, escalation, expiry-alert and link timings read by the scheduled checks | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setLeadScoring` | roles — Lead scoring weights, grades and response time | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setProjectTemplates` | roles — The phases new projects start from | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setFinanceSettings` | roles — Accepted payment methods (an off method is refused on new manual receipts), receipt accounts, invoice due days | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.saveIntegration` | roles — Integration fields; secrets are kept masked, never returned | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.testIntegration` | roles — Mock connection test until the backend connects the provider | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.addListItem` | roles — Fixed lists that take new items only; names unique in the list | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.updateListItem` | roles — Rename, recolour, probability, (de)activate; required built-in items stay active and keep their kind | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.reorderList` | roles | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.removeListItem` | roles — Added items only; built-in items are never deleted | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.createTemplate` | roles — Email, SMS and document templates; one default per channel and use | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.updateTemplate` | roles | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.sendTestTemplate` | roles — To the caller’s own email or phone only | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setDefaultTargets` | roles — Monthly targets for every engineer and month without their own | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setEngineerTargets` | roles — One engineer’s targets for one month | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.resetEngineerTargets` | roles — The month goes back to the default targets | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setCompanyProfile` | roles — Legal name, licence, TRN (shared with the VAT settings), contacts, logo and bank details on documents; audit-logged | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.proposeDocumentTemplate` | roles — INT-03: waits for the CEO or GM; an issued document keeps the version it was issued with | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.previewDocumentTemplate` | roles — INT-03: a draft or the version waiting for approval, laid out with sample data and a PREVIEW watermark; nothing is kept | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setLegalText` | roles — A new version of the portal Terms or Privacy Policy waits for the CEO or GM other than the editor (sensitive change legalText) before the portal shows it; the email signature is published at once; audit-logged | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setDocumentAsset` | roles — INT-03: PNG or JPG, 300 KB at most; printed only once a template version with it is approved; audit-logged | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.setSecuritySettings` | roles — Session timeout, password policy, sign-in lockout and backup frequency; audit-logged | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.signOutOtherSessions` | roles — Own sessions only, except the one making the request | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.endSession` | roles — Any user’s session except the caller’s current one; audit-logged | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.runBackup` | roles — Starts an encrypted backup now; audit-logged | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |

### Writes: migration

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `migration.approveOpeningBalances` | roles — Posts the opening journal entry; not the uploader; refused in a closed period or when one exists |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `migration.rejectOpeningBalances` | roles — With a reason |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |

### Writes: security

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `security.setUserRoles` | roles — The roles held besides the main one; not their own, never roles that check each other; audit-logged |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.createDelegation` | roles — Their own approvals only, between two times; the CEO or GM approves it | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  |  |  | ✔ |  | ✔ |  |  |  |  |
| `security.decideDelegation` | roles — Never whoever gives or gets it | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `security.revokeDelegation` | roles — Whoever gave it, or the CEO, GM or System Administrator | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  |  |  | ✔ |  | ✔ |  |  | ✔ |  |
| `security.proposeApprovalLimits` | roles — The other of the CEO and GM approves the change | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `security.decideApprovalLimits` | roles — Never whoever proposed it | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `security.simulateApprovalPolicy` | roles — ROL-06: the approval chain a request would get (kind, amount, project, supplier), with the policy in force or a draft; creates nothing | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.requestBreakGlass` | roles — Break-glass: specific roles or operations for at most 8 hours, with the reason; the CEO or GM approves it |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.decideBreakGlass` | roles — Never the requester; starts at once and ends by itself; re-authentication | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `security.revokeBreakGlass` | roles — The requester (their own grant), the CEO or GM | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.decideSensitiveChange` | roles — Never whoever proposed it; company and roles: CEO or GM, salary IBAN: Accounts | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `security.startTwoFactorSetup` | roles — Own account only | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `security.enableTwoFactor` | roles — Own account only, with a valid authenticator code | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `security.disableTwoFactor` | roles — Own account only; refused for the sensitive roles (SENSITIVE_TWO_FACTOR_ROLES) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `security.resetTwoFactor` | roles — Lost device: the user enrols again at the next sign-in; audit-logged |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.assignRole` | roles — Gives an employee an account with a role or changes it; not their own, never the last active System Administrator; audit-logged |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.setUserActive` | roles — Deactivates (no sign-in, session ends) or reactivates an account; not their own, never the last active System Administrator; audit-logged |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.setAuditorGrant` | roles — ROL-02: the period an external auditor reads and the last day of the grant; recent sign-in; audit-logged |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.setLegalHold` | roles — Event integrity: keeps a record or a range of days out of the tidy and the audit archive; with a reason; recent sign-in | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `security.releaseLegalHold` | roles — Event integrity: ends a hold, with a reason; recent sign-in | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Writes: workspace

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `workspace.createEvent` | roles — Any staff member adds a calendar event; seen by its creator, attendees, CEO and GM | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `workspace.updateEvent` | roles — Creator, CEO or GM only (engine) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `workspace.deleteEvent` | roles — Creator, CEO or GM only (engine) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `workspace.decideAdmin` | roles — Each item kind is checked again by its own rule | ✔ | ✔ | ✔ |  |  |  | ✔ | ✔ | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |

### Writes: ai

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `ai.askAssistant` | roles — Read-only CEO AI assistant (POST for the question text; changes no record); financial facts follow the AI rules | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `ai.recordPredictionFeedback` | roles — AI-03 / AI-06: confirm an alert, mark it a false alarm or dismiss it with a reason, on the kinds the role sees; changes no business record | ✔ | ✔ |  |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `ai.proposeThresholds` | roles — AI-06: propose new alert thresholds with the reason; they wait for a second approval | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `ai.decideThresholds` | roles — AI-06: the other executive approves or rejects a proposed threshold change | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Writes: contracting

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `contracting.createIpc` | roles — A draft payment certificate for a project and period, one open per project; a Project Manager on the projects he manages | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.updateIpc` | roles — While a draft: the period, retention and advance recovery percents, measured quantities (within the approved ones) and deductions | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.submitIpc` | roles — Sends the draft to the consultant; its figures are frozen from then on | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.certifyIpc` | roles — Records the consultant's certificate (reference, date, net certified up to the claim); never by whoever prepared or changed it | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.rejectIpc` | roles — The consultant returned it, with the reason; never by whoever prepared or changed it | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.reopenIpc` | roles — A returned certificate back to draft, unless the project has an open or a later one | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.invoiceIpc` | roles — The customer invoice for the certified net, against the payment schedule; it waits for approval like any other | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.createSubcontractor` | roles — Name, trades, contact, trade licence (unique) and insurance, rating; optional supplier account in AED for its bills | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `contracting.updateSubcontractor` | roles — The same details, or inactive (no new agreements) | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `contracting.createSubcontract` | roles — A draft agreement with an active subcontractor: scope, trades, value, retention and advance; a Project Manager on the projects he manages | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `contracting.updateSubcontract` | roles — Its terms, while a draft | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `contracting.setSubcontractStatus` | roles — Signed (licence and insurance not expired), then completed or terminated with the reason; not while a certificate waits | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `contracting.createSubcontractCertificate` | roles — A draft certificate on an active agreement, one at a time: work to date (amount or percent) and back-charges |  |  |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.updateSubcontractCertificate` | roles — While a draft |  |  |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.approveSubcontractCertificate` | roles — Never by whoever prepared or changed it; with an amount to pay | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.rejectSubcontractCertificate` | roles — With the reason; never by whoever prepared or changed it | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.billSubcontractCertificate` | roles — An approved certificate becomes a bill on the subcontractor's supplier account (total with VAT, due in 30 days) |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.registerGuarantee` | roles — A letter of guarantee the bank issued: kind, bank and reference (once), beneficiary, project or tender, amount, dates, margin | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.extendGuarantee` | roles — The bank's amendment to a later expiry; kept in its history | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.releaseGuarantee` | roles — Handed back by the beneficiary: the margin comes back | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.claimGuarantee` | roles — Called by the beneficiary while valid, up to its amount; management is told | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.cancelGuarantee` | roles — Withdrawn before it was used, with the reason | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |

### Writes: site

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `site.createEquipment` | roles — Owned or hired plant, in the yard or straight on a project; the plate or serial is unique | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `site.updateEquipment` | roles — The register details; the hour meter never runs back; off-hired and retired plant is read-only | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `site.moveEquipment` | roles — Allocate to a project, return to the yard, maintenance, off-hire (rented) or retire (owned, with the reason); kept as history | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `site.addEquipmentLog` | roles — Plant on that project now, one log per piece of plant and day; cost = daily rate × hours worked ÷ 8, at least half a day |  |  |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.createDailyReport` | roles — One report per project and day, today or earlier; register plant must be on that project that day |  |  |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.updateDailyReport` | roles — Its author only, while it is a draft or returned |  |  |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.submitDailyReport` | roles — Its author only; with the workers on site and an activity, unless the whole day was stopped |  |  |  |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.reviewDailyReport` | roles — Approve, or return with the reason; a submitted report, never your own | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `site.reportIncident` | roles — Near misses too; not in the future; injuries name the people hurt; lost days only for a lost-time injury |  |  |  |  |  |  | ✔ | ✔ |  |  | ✔ |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.updateIncident` | roles — The report and its investigation (root cause, corrective action) until it is closed |  |  |  |  |  |  | ✔ | ✔ |  |  | ✔ |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.closeIncident` | roles — Needs the corrective action | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `site.recordToolboxTalk` | roles — Today or earlier, on a project that is not completed |  |  |  |  |  |  | ✔ | ✔ |  |  | ✔ |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.requestPermit` | roles — A window of at most seven days that has not ended |  |  |  |  |  |  | ✔ | ✔ |  |  | ✔ |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.decidePermit` | roles — Approve, or reject with the reason; never your own request, never after its window ended | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `site.closePermit` | roles — An approved permit, once the work is done | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `site.createInspection` | roles — Work or material, for a day; a re-inspection follows a rejected request of the same project, once | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |
| `site.decideInspection` | roles — Records the consultant's decision on a pending request; comments with a rejection or approval with comments | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |
| `site.cancelInspection` | roles — A pending request, with the reason | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |
| `site.createNcr` | roles — Due today or later; a linked inspection request must be on the same project | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |
| `site.updateNcr` | roles — Details, root cause and corrective action, until it is closed | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |
| `site.closeNcr` | roles — Needs the corrective action | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |

## Reads

### Reads: sales

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `sales.listLeads` | roles | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.listDeals` | roles | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.listQuotations` | roles — Accounts reviews the payment schedule | ✔ | ✔ | ✔ | ✔ |  | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `sales.listApprovals` | roles | ✔ | ✔ | ✔ | ✔ |  | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `sales.listContracts` | roles | ✔ | ✔ | ✔ | ✔ |  | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `sales.quotationPdf` | roles — INT-03: the PDF as approved; whoever sees the quotation in the list | ✔ | ✔ | ✔ | ✔ |  | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `sales.contractPdf` | roles — INT-03: the PDF; whoever sees the contract in the list | ✔ | ✔ | ✔ | ✔ |  | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `sales.listHandoffs` | roles | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.listPartners` | roles — Consultants and main contractors named on submittals and projects | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |
| `sales.listFollowUps` | roles | ✔ | ✔ | ✔ | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `sales.listTeam` | roles | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Reads: presales

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `presales.listSurveys` | presales:view | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.listBoqs` | presales:view — Cost and margin only for roles that see cost | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.getBoq` | presales:view — Cost and margin only for roles that see cost | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.listSubmittals` | presales:view | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.listMaterials` | presales:view — Cost only for roles that see cost | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.materialPriceHistory` | roles — PRE-02: every price change of a catalog item (who, when, old and new, effective date); roles that see costs | ✔ | ✔ | ✔ |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `presales.listItemLinks` | roles — PRE-03: catalog materials and store items not linked yet, with the pairs of the same model | ✔ | ✔ |  |  |  | ✔ | ✔ |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `presales.traceItem` | roles — PRE-03: one item code end to end: BOQs, quotations, projects, material requests and purchase orders | ✔ | ✔ | ✔ |  |  | ✔ | ✔ | ✔ |  | ✔ |  |  |  | ✔ |  |  |  |  |  |  |

### Reads: marketing

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `marketing.listCampaigns` | roles — The campaign a lead came from; budgets on the Marketing pages | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.listContent` | marketing:view | ✔ | ✔ | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.listDesignRequests` | marketing:view | ✔ | ✔ | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.listSeoKeywords` | marketing:view | ✔ | ✔ | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `marketing.listAdsIntegrations` | roles — Ads account settings: Marketing Manager and System Admin configure, CEO / GM view | ✔ | ✔ |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |

### Reads: clients

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `clients.list` | roles — Sales, Estimation, Marketing and Accounts see the client file; the rest the name, the site and the contact on site | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |
| `clients.get360` | roles | ✔ | ✔ | ✔ | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Reads: workflow

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `workflow.listCases` | roles — Roles with a step in the chain from inquiry to AMC | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |  |
| `workflow.getFacts` | roles — Roles with a step in the chain from inquiry to AMC | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |  |

### Reads: projects

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `projects.list` | roles — Value, budget, costs and payment terms only for roles that see cost | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |
| `projects.get` | projects:view — Value, budget, costs and payment terms only for roles that see cost | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |
| `projects.listUnregistered` | roles — Signed contracts waiting to be registered as projects | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `projects.availability` | roles — Leave dates and load from HR, read-only, for picking a project team | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |
| `projects.profitability` | roles — Budget, cost and margin | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `projects.materialReconciliation` | roles — PRJ-06: planned with waste allowance vs issued, returned, consumed and installed; no prices | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |
| `projects.history` | projects:view | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |
| `projects.listLabor` | roles — Labour timesheets with hourly cost rates | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |
| `projects.laborRates` | roles — Hourly cost rates derived from HR salaries | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |  |

### Reads: technical

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `technical.listTasks` | roles — Accounts and Procurement for delays and dates | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  | ✔ | ✔ | ✔ |  |  | ✔ |  |  |
| `technical.listReports` | roles | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.siteReportPdf` | roles — SRV-02: an approved site report; Site Foreman: his own and those of the sites he works on | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.listChecklists` | roles | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.listSnags` | roles | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.listVisits` | roles — Site check-in and location of the crew | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `technical.listMaterialKits` | roles — Ready lists a material request is filled from | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |
| `technical.listWastePercents` | roles — PRJ-06: each model’s own waste percent, for the over-BOQ preview; nothing about stock | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |
| `technical.listSrfForms` | roles — SRF-03: the questions a material request asks for each system | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  |  |  |
| `technical.listMaterialIssues` | roles — Material issued to the site, without prices; the site team: their own projects | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |

### Reads: procurement

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `procurement.listSuppliers` | roles — Bank details only for Purchasing, Accounts and management | ✔ | ✔ |  |  |  | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `procurement.listMaterialRequests` | roles | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  | ✔ | ✔ | ✔ |  |  | ✔ |  |  |
| `procurement.listItemAlternatives` | roles — PRE-03: the approved alternatives the store keeps, suggested first for a material request substitute | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  | ✔ |  | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |  |  |
| `procurement.listPurchaseRequests` | roles | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `procurement.listConsolidationLines` | roles — PRJ-05: approved lines still to buy, by item | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `procurement.listRfqs` | roles — Supplier prices: never the storekeeper | ✔ | ✔ |  |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.rfqPdf` | roles — The RFQ as one invited supplier receives it: lines and quantities, the reply deadline and the RFQ terms of its template; never our costs | ✔ | ✔ |  |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `procurement.listPurchaseOrders` | roles — The site team: orders delivered to site, without prices | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  | ✔ | ✔ | ✔ |  |  | ✔ |  |  |
| `procurement.purchaseOrderPdf` | roles — INT-03: an approved purchase order with the PO terms of its template; priced, so not for the site team | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `procurement.materialRequestPdf` | roles — SRF-03: the material request as raised, with its form answers; quantities only | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  | ✔ | ✔ | ✔ |  |  | ✔ |  |  |
| `procurement.rfqScores` | roles — Supplier prices: never the storekeeper | ✔ | ✔ |  |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |

### Reads: store

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `store.listInventory` | roles — Stock balances: Procurement only (proposal p.13). PM sees shortages, Accounts sees cost in the books; never engineers | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.itemLabels` | roles — STR-04: barcode / QR labels of items (?ids, ?serials=1 one per serial in stock, ?copies) | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.lookupSerial` | roles — STR-04: where a scanned serial number is: item, status, store, project, receipt | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.listMovements` | roles | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.listReceipts` | roles | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.listAllocations` | roles | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.listCostPostings` | roles — Cost of issued stock | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `store.listAllocatable` | roles | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.listWarehouses` | procurement:view | ✔ | ✔ |  |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.listReturns` | roles | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.listAdjustments` | roles | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.listTransfers` | roles | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.listCounts` | roles | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.listSupplierReturns` | roles | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.listReservations` | roles — Stock set aside for projects, and the requests that could take it | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `store.listReservationMoves` | roles | ✔ | ✔ |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |

### Reads: finance

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `finance.listInvoices` | roles — Sales: their clients; project managers: their projects | ✔ | ✔ | ✔ | ✔ |  |  | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.listPayments` | roles — Sales: receipts of their clients only, never supplier payments | ✔ | ✔ | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.invoicePdf` | roles — INT-03: the PDF as issued; whoever sees the invoice in the list | ✔ | ✔ | ✔ | ✔ |  |  | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.creditNotePdf` | roles — FIN-05: an approved credit note as its own document; whoever sees the invoice in the list | ✔ | ✔ | ✔ | ✔ |  |  | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.voucherPdf` | roles — FIN-05: the receipt voucher (verified receipt) or payment voucher (recorded supplier payment) as issued; whoever sees the payment in the list | ✔ | ✔ | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.refundVoucherPdf` | roles — FIN-05: the refund voucher of an approved refund, as issued; whoever sees the payment in the list | ✔ | ✔ | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.listBills` | roles | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.listPetty` | roles | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.listAdvances` | roles — ACC-06: Accounts, CEO and GM see all; everyone else their own | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `finance.listClaims` | roles — ACC-06: Accounts, CEO and GM see all; everyone else their own | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `finance.listPayroll` | roles — Payroll runs: HR prepares, Accounts reviews and pays; the GM / CEO approve and see totals, not each employee's pay | ✔ | ✔ |  |  |  |  |  |  | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |
| `finance.payrollLines` | roles — Payroll lines: HR prepares, Accounts pays; payslips print for HR only |  |  |  |  |  |  |  |  | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |
| `finance.billableTerms` | roles | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.boqBillingStatus` | roles — FIN-03-EXT-01: each BOQ line of a project, contract and approved quantity and amount, billed and left to bill | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.creditControl` | roles — ACC-07: each customer's credit limit, payment terms, exposure, overdue days and credit hold (Sales: their own customers) | ✔ | ✔ | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.listProvisions` | roles — ACC-07: the doubtful-debt (ECL) provision the aging calls for, and those posted | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `finance.eInvoice` | roles — UAE-03: the PINT AE (UBL 2.1) document of an issued invoice or credit note, and its sends | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |

### Reads: accounting

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `accounting.listAccounts` | roles — ROL-02: the external auditor within the period of their grant | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  | ✔ |
| `accounting.listEntries` | roles — ROL-02: the external auditor within the period of their grant | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  | ✔ |
| `accounting.listPeriods` | roles — ROL-02: the external auditor within the period of their grant | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  | ✔ |
| `accounting.periodChecklist` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.settings` | roles — ROL-02: the external auditor within the period of their grant | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  | ✔ |
| `accounting.listExchangeRates` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.ledger` | roles — ROL-02: the external auditor within the period of their grant | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  | ✔ |
| `accounting.ledgerPdf` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.trialBalance` | roles — ROL-02: the external auditor within the period of their grant | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  | ✔ |
| `accounting.balanceSheet` | roles — ROL-02: the external auditor within the period of their grant | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  | ✔ |
| `accounting.profitAndLoss` | roles — ROL-02: the external auditor within the period of their grant | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  | ✔ |
| `accounting.profitAndLossPdf` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.vatReturn` | roles — ROL-02: the external auditor within the period of their grant | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  | ✔ |
| `accounting.corporateTax` | roles — ROL-02: the external auditor within the period of their grant | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  | ✔ |
| `accounting.cashFlow` | roles — ROL-02: the external auditor within the period of their grant | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  | ✔ |
| `accounting.profitability` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.pnlComparison` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.costCentreReport` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.customerStatement` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.listStatements` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.bookItems` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.listBankAccounts` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.auditTrail` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.listFixedAssets` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `accounting.listBudgets` | finance:view | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |

### Reads: hr

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `hr.listEmployees` | roles — The staff directory: name, job, department and work contacts | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.listProfiles` | roles — HR and management: everyone; salary, bank and identity for HR and Accounts only; others their own | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.listAttendance` | roles — HR and management: everyone; others their own and their direct reports | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.listLeave` | roles — HR and management: everyone; others their own requests and their direct reports | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.listCandidates` | roles | ✔ | ✔ |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.payPolicy` | roles — The pay rules: deduction types and cap, loans, end of service | ✔ | ✔ |  |  |  |  |  |  | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.listSalaryChanges` | roles — Salary changes, never one's own | ✔ | ✔ |  |  |  |  |  |  | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.settlement` | roles — What a final settlement starts from |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.listDeductions` | roles — Deductions from pay with their evidence | ✔ | ✔ |  |  |  |  |  |  | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.listLoans` | roles — Employee loans and what is left of each | ✔ | ✔ |  |  |  |  |  |  | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.timePolicy` | roles — The attendance, leave and overtime rules | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.listAttendanceRequests` | roles — HR and management: everyone; others their own and their direct reports | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.listOvertime` | roles — HR and management: everyone; others their own and their direct reports; the pay shows to HR and whom it pays | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.listVehicles` | roles — HR, Accounts and management: every vehicle; others the one they hold | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.listViolations` | roles — HR, Accounts and management: every case; others what they were charged | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.fleetCosts` | roles — HR-06: the company share of vehicle cases, allocated by department or project | ✔ | ✔ |  |  |  |  |  |  | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.myPay` | roles — One's own payslips once paid in full, deductions and loans | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.payslipPdf` | roles — HR-11: a payslip of a run paid in full; one’s own only, HR anyone’s | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.listPayrollHistory` | roles — Payslips imported from the old system: read-only, HR and Accounts only, like the payroll lines |  |  |  |  |  |  |  |  | ✔ |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.listEvaluations` | roles — HR and management: everyone; others their own and their direct reports | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.listDocuments` | roles — Employee documents and payslips are HR only |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.listLetters` | roles — The HR letters issued to an employee |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.letterPdf` | roles — An issued HR letter again: the same stored file |  |  |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.listTraining` | roles — HR and management: everyone; others their own and their direct reports | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.listAssets` | roles — HR, Accounts and management: every asset; others what they hold | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.payrollCost` | roles — HR reports: payroll cost per month and department, totals only (no salary per person) | ✔ | ✔ |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |
| `hr.teams` | roles — Who is on the field and maintenance teams | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  | ✔ | ✔ |  |  | ✔ | ✔ | ✔ |  |  |
| `hr.listDepartments` | roles — ROL-02: departments and sub-departments, their base department and head | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `hr.listJobTitles` | roles — ROL-02: job titles with their department and grade | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |

### Reads: service

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `service.listTickets` | roles — Sales: tickets of their clients; site staff: tickets assigned to them | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  | ✔ | ✔ | ✔ |  |  |
| `service.listAmc` | roles — Sales: their clients | ✔ | ✔ | ✔ | ✔ |  | ✔ |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.amcPdf` | roles — The AMC contract with the AMC terms of its template; Sales: their clients | ✔ | ✔ | ✔ | ✔ |  | ✔ |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.listAmcReady` | maintenance:view | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.listPreventive` | maintenance:view | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.listDevices` | maintenance:view | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.warrantyCertificatePdf` | maintenance:view — Once the handover is signed: the installed devices with serials and warranty dates, and the warranty terms (exclusions) of its template | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.suggestions` | maintenance:view | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.listParts` | roles — Parts requested for tickets and visits; their cost only for roles that see cost | ✔ | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |  |  | ✔ | ✔ |  |  |  |
| `service.listCosts` | roles — Labour and transport costs, and the profit of contracts and tickets | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |

### Reads: insights

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `insights.dashboard` | roles — Management dashboard | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `insights.figures` | roles — Sales Manager: monthly sales against target only | ✔ | ✔ | ✔ |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `insights.calendar` | roles — Own department and own entries | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.notifications` | roles — Own notifications | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.notificationPrefs` | roles — Own preferences | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.pushDevices` | roles — INT-01: own browsers with push on, and the VAPID public key | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.budgetReport` | roles — The period against the one before, and projects against their budgets | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `insights.budgetReportPdf` | roles — RPT-01: the same as a bilingual PDF; logged as an export | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `insights.alertsLog` | roles — Project delay alerts and who acknowledged them | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  | ✔ |  |
| `insights.listAuditLog` | roles — Who changed what, across the modules | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.dataAccessLog` | roles — Event integrity: who viewed or exported sensitive data, and every read of the external auditor | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.settings` | roles — Working days, VAT, reminders and other rules the screens follow; no secrets | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `insights.listReports` | roles | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.listReportSchedules` | roles — Own schedules and those sent to the person; CEO / GM all | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `insights.integrations` | roles — Payment gateway, SMS, email, PBX and biometric settings; secrets come back masked | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.companyProfile` | roles — Company name, address and logo printed on documents | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `insights.documentTemplates` | roles — INT-03: header, footer, terms and optional parts of each official PDF, with its versions | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.documentAssets` | roles — INT-03: the company stamp and authorised signature images on file | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.legalTexts` | roles — The portal Terms of Use and Privacy Policy and the email signature, with their versions; empty until set | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.securitySettings` | roles — Idle sign-out and password rules | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `insights.listSessions` | roles — Signed-in sessions of every user (device, IP, last activity) | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.listBackups` | roles — Backup history and restore tests | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.fixedLists` | roles — Dropdown lists | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `insights.templates` | roles | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.templateSamples` | roles | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `insights.salesTargets` | roles | ✔ | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |

### Reads: workspace

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `workspace.listEvents` | roles — Entries the person created or is invited to | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `workspace.myDay` | roles — Own work, from the lists the role may read | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `workspace.scan` | roles — The record behind a scanned code, of the lists the role may read | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |

### Reads: ai

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `ai.predictions` | roles — Predictive risk signals, read-only: CEO / GM all; PM project risks; Procurement and the store stock; Accountant cash flow | ✔ | ✔ |  |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `ai.predictionFeedback` | roles — AI-03: feedback on the alerts and the accuracy per month, for the kinds the role sees | ✔ | ✔ |  |  |  |  |  | ✔ | ✔ | ✔ |  |  |  | ✔ | ✔ |  |  |  |  |  |
| `ai.thresholds` | roles — AI-06: the alert thresholds, their changes and the feedback to review them against | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

### Reads: security

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `security.listTwoFactorUsers` | roles — Who is enrolled in 2FA; CEO / GM view only | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.listUserAccounts` | roles — User accounts, roles and status; CEO / GM view only | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.listLegalHolds` | roles — Event integrity: legal holds in force and released | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.listDelegations` | roles — Those they gave or were given; CEO, GM and the System Administrator see all | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `security.delegationPending` | roles — ROL-04: what already waits for the grantor that the delegate may decide now; the delegate, the grantor, CEO, GM and System Administrator | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `security.approvalLimits` | roles — Amounts above which the GM or CEO approves; empty until set | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.approvalChains` | roles — ROL-06: a record's approval chain for the inbox: the current and remaining steps and the decisions taken; no amounts | ✔ | ✔ | ✔ |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  |  | ✔ |  | ✔ |  |  | ✔ |  |
| `security.listBreakGlass` | roles — Break-glass grants and every call made with them: the System Administrator their own, CEO / GM all | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ✔ |  |
| `security.listSensitiveChanges` | roles — Changes waiting for a second person (company IBAN/TRN/legal name, salary IBAN, sensitive roles): those the reader decides or proposed | ✔ | ✔ |  |  |  |  |  |  | ✔ |  | ✔ |  |  |  |  |  |  |  | ✔ |  |
| `security.myTwoFactor` | roles — Own enrolment | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |

### Reads: migration

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `migration.listOpeningBalances` | roles — Migrated opening balances and their approval |  |  |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  | ✔ |  |

### Reads: contracting

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `contracting.listIpcs` | roles — Payment certificates with their figures and invoice; a Project Manager those of the projects he manages | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.listSubcontractors` | roles — The subcontractor register with licence and insurance expiries | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `contracting.listSubcontracts` | roles — Agreements with the work certified on them; a Project Manager those on the projects he manages | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `contracting.listSubcontractCertificates` | roles — Certificates with their figures and bill; a Project Manager those on the projects he manages | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `contracting.listGuarantees` | roles — Letters of guarantee with their expiry and margin; a Project Manager those of the projects he manages | ✔ | ✔ | ✔ |  |  |  | ✔ | ✔ | ✔ |  |  |  |  |  |  |  |  |  |  |  |
| `contracting.listTenders` | roles — Open tenders (code and title) a bid bond is registered for | ✔ | ✔ |  |  |  |  |  |  | ✔ |  |  |  |  |  |  |  |  |  |  |  |

### Reads: site

| Endpoint | Rule | ceo | gm | salesManager | salesEngineer | marketingManager | presalesEngineer | technicalManager | projectManager | accountant | procurementOfficer | hrManager | maintenanceEngineer | technicalEngineer | procurementManager | storekeeper | maintenanceManager | customerServiceAgent | technician | systemAdmin | externalAuditor |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `site.listSiteProjects` | roles — Project codes and names for the site screens; no money | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ | ✔ |  | ✔ | ✔ |  |  |  | ✔ |  |  |
| `site.listEquipment` | roles — The daily rate only for roles that see cost | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  | ✔ | ✔ |  |  |  | ✔ |  |  |
| `site.listEquipmentLogs` | roles — The rate and cost only for roles that see cost | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  | ✔ | ✔ |  |  |  | ✔ |  |  |
| `site.equipmentCosts` | roles — Logged plant cost and hours per project and per piece of plant: the roles that see cost | ✔ | ✔ |  |  |  |  | ✔ | ✔ | ✔ | ✔ |  |  |  | ✔ |  |  |  |  |  |  |
| `site.listDailyReports` | roles — The delivery team and the executives | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.listIncidents` | roles — The delivery team, HSE (HR manager) and the executives | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  | ✔ |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.listToolboxTalks` | roles — The delivery team, HSE (HR manager) and the executives | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  | ✔ |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.listPermits` | roles — The delivery team, HSE (HR manager) and the executives | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  | ✔ |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.listInspections` | roles — The delivery team and the executives | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |
| `site.listNcrs` | roles — The delivery team and the executives | ✔ | ✔ |  |  |  |  | ✔ | ✔ |  |  |  |  | ✔ |  |  |  |  | ✔ |  |  |

## Row-level scope

Applied after the endpoint rule. Reads drop rows outside the caller’s scope (a single record answers 403);
writes answer 403 when any target record is outside it.

| Scope | Roles | Sees and changes |
| --- | --- | --- |
| own | `salesEngineer` | Records he owns (`ownerId` is his employee id). |
| team | `salesManager` | Records owned by his team: the sales staff whose HR profile reports to him (`EmployeeProfile.managerId`), plus his own, unassigned records and leads he entered. |
| marketing | `marketingManager` | Leads entered by Marketing staff and inbound leads not yet handed to Sales (status `new`), the clients of those leads, workflow cases still at the lead stage, and campaign-level aggregates (`marketing.listCampaigns`). No deals, quotations, contracts or follow-ups; the sales team list only to hand a lead to an engineer. |
| all | every other role | Every row. CEO and GM; Estimation too, because one estimation team surveys and prices every deal and needs the lead, deal and quotation behind each survey and BOQ; and the back-office roles (Accounts, Projects, Technical, Procurement) that pick up records from every sales engineer. Delivery records are narrowed separately: a Project Manager sees only the projects he manages and a Site Foreman only the site tasks assigned to him. |

| Endpoint | Decided by |
| --- | --- |
| `sales.listLeads` | lead |
| `sales.listDeals` | deal |
| `sales.listQuotations` | quotation; its cost only for roles that see cost |
| `sales.listApprovals` | quotation of the approval |
| `sales.listContracts` | contract |
| `sales.quotationPdf` | quotation |
| `sales.contractPdf` | contract |
| `sales.listHandoffs` | handoff |
| `sales.listFollowUps` | follow-up |
| `sales.listTeam` | sales employee (Marketing sees the list to hand leads over) |
| `sales.createLead` | new owner |
| `sales.assignLeads` | leads and the new owner |
| `sales.convertLeads` | leads |
| `sales.disqualifyLeads` | leads |
| `sales.setLeadFollowUp` | lead |
| `sales.rateLead` | lead |
| `sales.moveDeal` | deal |
| `sales.reopenDeal` | deal |
| `sales.requestLost` | deal |
| `sales.decideLost` | deal |
| `sales.cancelQuotation` | quotation |
| `sales.updateDiscount` | quotation |
| `sales.submitQuotations` | quotations |
| `sales.reviewPaymentSchedule` | quotation |
| `sales.proposeScheduleChange` | quotation |
| `sales.reviewScheduleChange` | quotation |
| `sales.recordScheduleChangeConsent` | quotation |
| `sales.reviseQuotation` | quotation |
| `sales.approveQuotations` | quotations |
| `sales.rejectQuotation` | quotation |
| `sales.sendContractLink` | contract |
| `sales.revokeContractLink` | contract |
| `sales.logVerbalAcceptance` | contract |
| `sales.requestStartException` | contract |
| `sales.convertToProject` | contract |
| `sales.createFollowUp` | client and the follow-up owner |
| `sales.completeFollowUps` | follow-ups |
| `sales.updateFollowUp` | follow-up |
| `sales.closeFollowUp` | follow-up |
| `sales.setTarget` | sales employee |
| `sales.reassignClients` | clients and the new owner |
| `presales.listSurveys` | survey (deal owner) |
| `presales.listBoqs` | BOQ (deal owner); selling prices only, without cost and margin, for roles that do not see cost |
| `presales.getBoq` | BOQ (deal owner); selling prices only, without cost and margin, for roles that do not see cost |
| `presales.listMaterials` | cost only for roles that see cost |
| `presales.generateQuotation` | BOQ (deal owner) |
| `presales.requestSurvey` | deal owner |
| `presales.startBoq` | survey (deal owner) |
| `clients.list` | client owner; value, balance, tax number, credit limit and terms only for Sales, Estimation, Accounts and management |
| `clients.get360` | client owner |
| `clients.update` | client owner |
| `workflow.listCases` | sales owner of the case; its value only for Sales and roles that see cost |
| `workflow.getFacts` | sales owner of the case; each record behind a step only for roles that may read its list |
| `insights.calendar` | owner of sales entries (surveys, follow-ups, quotation expiry, contracts); entries of a department only for roles that see it |
| `insights.figures` | Sales Manager: monthly sales and target only |
| `insights.alertsLog` | reminders, exports and refused calls only for CEO / GM and the System Administrator |
| `projects.list` | project (Project Manager: projects he manages, `pmId`; Sales: their projects); money only for roles that see cost |
| `projects.get` | project (Project Manager: projects he manages); money only for roles that see cost |
| `projects.profitability` | project (Project Manager: projects he manages) |
| `projects.materialReconciliation` | project (Project Manager: projects he manages) |
| `projects.history` | project (Project Manager: projects he manages) |
| `technical.listTasks` | site task (Technician: tasks assigned to him, `assigneeId`) |
| `technical.listReports` | site report (Technician: his own and those of the sites he works on) |
| `technical.siteReportPdf` | site report (Technician: his own and those of the sites he works on) |
| `technical.listChecklists` | checklist (Technician: the sites he works on) |
| `technical.listSnags` | snag (Technician: the sites he works on) |
| `technical.listVisits` | site visit (Technician: his own) |
| `technical.moveTask` | site task (Technician: tasks assigned to him) |
| `technical.updateTask` | site task (Technician: tasks assigned to him) |
| `procurement.listSuppliers` | bank details only for Purchasing, Accounts and management |
| `procurement.listMaterialRequests` | line costs left out for the site team |
| `procurement.listPurchaseOrders` | the site team: orders delivered straight to site, without prices |
| `finance.listInvoices` | client owner (Sales); project (Project Manager: projects he manages) |
| `finance.listPayments` | client owner (Sales: receipts of their clients, never supplier payments) |
| `finance.invoicePdf` | invoice: client owner (Sales); project (Project Manager: projects he manages) |
| `finance.creditNotePdf` | invoice: client owner (Sales); project (Project Manager: projects he manages) |
| `finance.voucherPdf` | payment: client owner (Sales: receipts of their clients, never supplier payments) |
| `finance.refundVoucherPdf` | payment: client owner (Sales: receipts of their clients) |
| `finance.creditControl` | client owner (Sales: their own customers) |
| `hr.listProfiles` | employee (HR, management and Accounts: everyone; others: themselves and their direct reports) |
| `hr.listLeave` | employee (HR and management: everyone; others: themselves and their direct reports) |
| `hr.listAttendance` | employee (HR and management: everyone; others: themselves and their direct reports) |
| `hr.listAttendanceRequests` | employee (HR and management: everyone; others: themselves and their direct reports) |
| `hr.listOvertime` | employee (HR and management: everyone; others: themselves and their direct reports) |
| `hr.listEvaluations` | employee (HR and management: everyone; others: themselves and their direct reports) |
| `hr.listTraining` | employee (HR and management: everyone; others: themselves and their direct reports) |
| `hr.listAssets` | holder (HR, Accounts and management: every asset; others: what they hold) |
| `service.listTickets` | client owner (Sales); ticket (Site Foreman and Site Engineer: assigned to them) |
| `service.listAmc` | client owner (Sales) |
| `service.amcPdf` | AMC: client owner (Sales) |
| `service.listAmcReady` | money only for roles that see cost |
| `service.listPreventive` | visit (Maintenance Engineer, Site Foreman, Site Engineer: assigned to them) |

