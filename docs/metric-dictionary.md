# Metric dictionary (FIN-01)

Generated from `src/features/dashboard/metricDictionary.ts` by `npm run docs:metrics`. Do not edit by hand.

## Signed sales (contract value) · المبيعات الموقعة (قيمة العقود)

|               |                                                                            |
| ------------- | -------------------------------------------------------------------------- |
| Formula       | Sum of contract value of projects whose contract was signed in the period. |
| Sources       | projects, contracts                                                        |
| Status filter | Every registered project (a project is registered from a signed contract)  |
| Date field    | Project start date                                                         |
| Currency      | AED (company currency)                                                     |
| VAT           | Excluding VAT                                                              |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)        |
| Owner         | Sales Manager                                                              |

## Invoiced revenue · الإيراد المفوتر

|               |                                                                                                                                   |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Formula       | Sum of invoice net amounts (after approved credit notes) of invoices issued in the period.                                        |
| Sources       | invoices, invoices.creditNotes                                                                                                    |
| Status filter | Issued only: sent, partial, paid, overdue. Drafts (pendingApproval), rejected and void excluded; credit notes count once approved |
| Date field    | Invoice issue date                                                                                                                |
| Currency      | AED (company currency)                                                                                                            |
| VAT           | Excluding VAT (output VAT is a liability, not revenue)                                                                            |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                                                               |
| Owner         | Accountant / Finance Manager                                                                                                      |

## Recognized revenue · الإيراد المعترف به

|               |                                                                                                                                                                                                                         |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formula       | Contract value × the approved progress made in the period (progress at the period end − progress at its start), per project. Progress at a date: per area, the latest report approved by then, averaged over the areas. |
| Sources       | projects, projects.progressSubmissions                                                                                                                                                                                  |
| Status filter | Projects in scope; approved progress reports only                                                                                                                                                                       |
| Date field    | Progress report approval date                                                                                                                                                                                           |
| Currency      | AED (company currency)                                                                                                                                                                                                  |
| VAT           | Excluding VAT                                                                                                                                                                                                           |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                                                                                                                                                     |
| Owner         | Accountant / Finance Manager (revenue policy in Settings › Finance)                                                                                                                                                     |

## Cash received · النقد المحصّل

|               |                                                                     |
| ------------- | ------------------------------------------------------------------- |
| Formula       | Sum of customer receipts verified by Finance in the period.         |
| Sources       | payments (direction in)                                             |
| Status filter | Verified receipts only; pending, failed and refunded excluded       |
| Date field    | Payment date                                                        |
| Currency      | AED (company currency)                                              |
| VAT           | Including VAT (cash as received)                                    |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards) |
| Owner         | Accountant / Finance Manager                                        |

## Expenses · المصروفات

|               |                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------- |
| Formula       | Supplier bills (net of input VAT) + approved petty cash + monthly payroll × months in the period. |
| Sources       | bills, petty_cash, payroll                                                                        |
| Status filter | Bills: all, voided ones count zero. Petty cash: approved only                                     |
| Date field    | Bill issue date; petty cash claim date; payroll by month                                          |
| Currency      | AED (company currency)                                                                            |
| VAT           | Excluding recoverable input VAT, the same basis as revenue                                        |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                               |
| Owner         | Accountant / Finance Manager                                                                      |

## Net profit · صافي الربح

|               |                                                                     |
| ------------- | ------------------------------------------------------------------- |
| Formula       | Invoiced revenue − expenses, for the same period and branch.        |
| Sources       | invoicedRevenue, expenses                                           |
| Status filter | As the two inputs                                                   |
| Date field    | As the two inputs                                                   |
| Currency      | AED (company currency)                                              |
| VAT           | Excluding VAT                                                       |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards) |
| Owner         | CEO / GM                                                            |

## Gross profit · مجمل الربح

|               |                                                                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Formula       | Recognized revenue − direct project cost (materials issued to projects + manual site bills charged to a project, net of VAT), for the period. |
| Sources       | projects.progressSubmissions, cost_postings, bills                                                                                            |
| Status filter | Approved progress; posted cost postings; manual bills with a project                                                                          |
| Date field    | Progress approval date; cost posting date; bill issue date                                                                                    |
| Currency      | AED (company currency)                                                                                                                        |
| VAT           | Excluding VAT                                                                                                                                 |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                                                                           |
| Owner         | CEO / GM                                                                                                                                      |

## Opening cash · النقد أول الفترة

|               |                                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------- |
| Formula       | Balance of the bank and cash accounts in the books before the first day of the period (opening entries included). |
| Sources       | journal_entries, journal_lines                                                                                    |
| Status filter | Posted entries                                                                                                    |
| Date field    | Entry date                                                                                                        |
| Currency      | AED (company currency)                                                                                            |
| VAT           | Cash as booked                                                                                                    |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                                               |
| Owner         | Accountant / Finance Manager                                                                                      |

## Cash receipts · المقبوضات

|               |                                                                                                                |
| ------------- | -------------------------------------------------------------------------------------------------------------- |
| Formula       | Debits to the bank and cash accounts in the period; entries that only move cash between own accounts excluded. |
| Sources       | journal_entries, journal_lines                                                                                 |
| Status filter | Posted entries                                                                                                 |
| Date field    | Entry date                                                                                                     |
| Currency      | AED (company currency)                                                                                         |
| VAT           | Cash as booked                                                                                                 |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                                            |
| Owner         | Accountant / Finance Manager                                                                                   |

## Cash payments · المدفوعات

|               |                                                                                                                 |
| ------------- | --------------------------------------------------------------------------------------------------------------- |
| Formula       | Credits to the bank and cash accounts in the period; entries that only move cash between own accounts excluded. |
| Sources       | journal_entries, journal_lines                                                                                  |
| Status filter | Posted entries                                                                                                  |
| Date field    | Entry date                                                                                                      |
| Currency      | AED (company currency)                                                                                          |
| VAT           | Cash as booked                                                                                                  |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                                             |
| Owner         | Accountant / Finance Manager                                                                                    |

## Closing cash · النقد آخر الفترة

|               |                                                                     |
| ------------- | ------------------------------------------------------------------- |
| Formula       | Opening cash + receipts − payments.                                 |
| Sources       | journal_entries, journal_lines                                      |
| Status filter | Posted entries                                                      |
| Date field    | Up to today (or the period end)                                     |
| Currency      | AED (company currency)                                              |
| VAT           | Cash as booked                                                      |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards) |
| Owner         | Accountant / Finance Manager                                        |

## Cash forecast (30 days) · النقد المتوقع (30 يومًا)

|               |                                                                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Formula       | Closing cash + open customer balances due in the next 30 days − open supplier balances due by then (overdue included) − one month of payroll. |
| Sources       | journal_lines, invoices, bills, hr_profiles                                                                                                   |
| Status filter | Issued invoices with a balance; bills with a balance                                                                                          |
| Date field    | Due date within today + 30 days                                                                                                               |
| Currency      | AED (company currency)                                                                                                                        |
| VAT           | Including VAT (cash)                                                                                                                          |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                                                                           |
| Owner         | Accountant / Finance Manager                                                                                                                  |

## Retention held · المحتجزات

|               |                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------------- |
| Formula       | Per open invoice with retention not yet released: min(retention amount, total − paid); summed. |
| Sources       | invoices.retention                                                                             |
| Status filter | Issued invoices with an open balance; void, rejected and drafts excluded                       |
| Date field    | Retention release date (for the cash forecast)                                                 |
| Currency      | AED (company currency)                                                                         |
| VAT           | Including VAT (a share of the invoice total)                                                   |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                            |
| Owner         | Accountant / Finance Manager                                                                   |

## Disputed receivables · المستحقات المعترض عليها

|               |                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------- |
| Formula       | Sum of total − paid of open invoices with an open dispute (raised, not settled), and their count. |
| Sources       | invoices.dispute                                                                                  |
| Status filter | Issued invoices with an open balance and an open dispute                                          |
| Date field    | Dispute raised date                                                                               |
| Currency      | AED (company currency)                                                                            |
| VAT           | Including VAT                                                                                     |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                               |
| Owner         | Accountant / Finance Manager                                                                      |

## Receivables not yet due · الذمم غير المستحقة بعد

|               |                                                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formula       | Open balance (total − paid − retention held) of issued invoices whose due date has not passed. Each balance is listed under its collection owner (the client owner). |
| Sources       | invoices, clients                                                                                                                                                    |
| Status filter | Issued invoices with a balance; void excluded                                                                                                                        |
| Date field    | Due date                                                                                                                                                             |
| Currency      | AED (company currency)                                                                                                                                               |
| VAT           | Including VAT                                                                                                                                                        |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                                                                                                  |
| Owner         | Accountant / Finance Manager                                                                                                                                         |

## Weighted pipeline · خط المبيعات المرجّح

|               |                                                                            |
| ------------- | -------------------------------------------------------------------------- |
| Formula       | Σ open deal value × the probability of its stage (Settings › Fixed lists). |
| Sources       | deals, fixed_lists (pipelineStages)                                        |
| Status filter | Open deals: not won, handed over or lost                                   |
| Date field    | Today                                                                      |
| Currency      | AED (company currency)                                                     |
| VAT           | Excluding VAT                                                              |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)        |
| Owner         | Sales Manager                                                              |

## Average deal size · متوسط قيمة الصفقة

|               |                                                                     |
| ------------- | ------------------------------------------------------------------- |
| Formula       | Contract value signed in the period ÷ number of contracts signed.   |
| Sources       | contracts                                                           |
| Status filter | Signed contracts                                                    |
| Date field    | Contract signing date                                               |
| Currency      | AED (company currency)                                              |
| VAT           | Excluding VAT                                                       |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards) |
| Owner         | Sales Manager                                                       |

## Sales cycle · مدة دورة البيع

|               |                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------- |
| Formula       | Average days from deal creation to contract signing, for contracts signed in the period. |
| Sources       | deals, contracts                                                                         |
| Status filter | Signed contracts with their deal                                                         |
| Date field    | Contract signing date                                                                    |
| Currency      | Days                                                                                     |
| VAT           | Not applicable                                                                           |
| Rounding      | Whole days                                                                               |
| Owner         | Sales Manager                                                                            |

## Gross margin % · هامش الربح الإجمالي %

|               |                                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Formula       | (Recognized revenue − direct project cost) ÷ recognized revenue × 100, for the period. Zero when nothing was recognized. |
| Sources       | recognizedRevenue, cost_postings, bills                                                                                  |
| Status filter | As the inputs                                                                                                            |
| Date field    | As the inputs                                                                                                            |
| Currency      | %                                                                                                                        |
| VAT           | Excluding VAT                                                                                                            |
| Rounding      | 1 decimal                                                                                                                |
| Owner         | CEO / GM                                                                                                                 |

## Net margin % · هامش صافي الربح %

|               |                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------- |
| Formula       | Net profit ÷ recognized revenue × 100, for the period. Zero when nothing was recognized. |
| Sources       | netProfit, recognizedRevenue                                                             |
| Status filter | As the inputs                                                                            |
| Date field    | As the inputs                                                                            |
| Currency      | %                                                                                        |
| VAT           | Excluding VAT                                                                            |
| Rounding      | 1 decimal                                                                                |
| Owner         | CEO / GM                                                                                 |

## Receivables aging · أعمار الذمم المدينة

|               |                                                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------------------------------- |
| Formula       | Open balance (total − paid) of issued invoices by days past due: current (not yet due), 1–30, 31–60, 61–90, 90+. |
| Sources       | invoices                                                                                                         |
| Status filter | Issued invoices with a balance; drafts, rejected and void excluded                                               |
| Date field    | Due date, counted in calendar days to today                                                                      |
| Currency      | AED (company currency)                                                                                           |
| VAT           | Including VAT (what the customer owes)                                                                           |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                                              |
| Owner         | Accountant / Finance Manager                                                                                     |

## Overdue receivables · المديونيات المتأخرة

|               |                                                                       |
| ------------- | --------------------------------------------------------------------- |
| Formula       | Open balance of issued invoices past their due date.                  |
| Sources       | invoices                                                              |
| Status filter | Status overdue; void excluded; approved credit notes already deducted |
| Date field    | Due date                                                              |
| Currency      | AED (company currency)                                                |
| VAT           | Including VAT                                                         |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)   |
| Owner         | Accountant / Finance Manager                                          |

## Collection rate % · نسبة التحصيل %

|               |                                                     |
| ------------- | --------------------------------------------------- |
| Formula       | Amount paid on issued invoices ÷ their total × 100. |
| Sources       | invoices                                            |
| Status filter | Issued invoices; void excluded                      |
| Date field    | All time                                            |
| Currency      | %                                                   |
| VAT           | Including VAT on both sides                         |
| Rounding      | 1 decimal                                           |
| Owner         | Accountant / Finance Manager                        |

## Days sales outstanding · متوسط أيام التحصيل

|               |                                                                                                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formula       | Closing receivables ÷ invoiced amount for the period × days in the period. Closing receivables: open balance of the invoices issued by the period end. Zero when nothing was invoiced. |
| Sources       | invoices                                                                                                                                                                               |
| Status filter | Issued invoices; drafts, rejected and void excluded; approved credit notes and write-offs deducted                                                                                     |
| Date field    | Invoice issue date; period start to today (or the period end)                                                                                                                          |
| Currency      | Days                                                                                                                                                                                   |
| VAT           | Receivables incl. VAT ÷ invoiced incl. VAT                                                                                                                                             |
| Rounding      | Whole days                                                                                                                                                                             |
| Owner         | Accountant / Finance Manager                                                                                                                                                           |

## Sales achievement % · نسبة تحقيق المبيعات %

|               |                                                                                                                                                                                                                                                                                    |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formula       | Eligible closed-won value ÷ (monthly sales target × months in the period) × 100. Eligible: a contract signed by the customer, from a quotation Accounts and the GM approved, at its value excluding VAT. A signed contract cannot be cancelled in the system, so none is deducted. |
| Sources       | contracts, sales_targets                                                                                                                                                                                                                                                           |
| Status filter | Signed and converted contracts                                                                                                                                                                                                                                                     |
| Date field    | Contract signing date                                                                                                                                                                                                                                                              |
| Currency      | %                                                                                                                                                                                                                                                                                  |
| VAT           | Excluding VAT                                                                                                                                                                                                                                                                      |
| Rounding      | 1 decimal                                                                                                                                                                                                                                                                          |
| Owner         | Sales Manager                                                                                                                                                                                                                                                                      |

## Quote conversion % (count) · نسبة تحويل العروض % (بالعدد)

|               |                                                                                                                                                                 |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formula       | Quotations won (contract signed) ÷ quotations sent to customers, both from the quotations created in the period (one cohort; the latest version of each) × 100. |
| Sources       | quotations, contracts                                                                                                                                           |
| Status filter | Sent: approved, submitted or expired, or under contract. Won: contract signed or converted                                                                      |
| Date field    | Quotation date                                                                                                                                                  |
| Currency      | %                                                                                                                                                               |
| VAT           | Not applicable                                                                                                                                                  |
| Rounding      | 1 decimal                                                                                                                                                       |
| Owner         | Sales Manager                                                                                                                                                   |

## Quote conversion % (value) · نسبة تحويل العروض % (بالقيمة)

|               |                                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| Formula       | Net value of the quotations won ÷ net value of the quotations sent, for the same cohort as the count × 100. |
| Sources       | quotations, contracts                                                                                       |
| Status filter | As quote conversion (count)                                                                                 |
| Date field    | Quotation date                                                                                              |
| Currency      | %                                                                                                           |
| VAT           | Excluding VAT                                                                                               |
| Rounding      | 1 decimal                                                                                                   |
| Owner         | Sales Manager                                                                                               |

## Win rate % · نسبة الفوز %

|               |                                                                                                                                                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Formula       | Deals closed-won ÷ (closed-won + closed-lost), for deals closed in the period × 100. Won when the contract was signed; lost when the Sales Manager approved closing it (older records without either date: the creation date). |
| Sources       | deals, contracts, deals.lostRequests                                                                                                                                                                                           |
| Status filter | Closed deals only (won, handover, lost)                                                                                                                                                                                        |
| Date field    | Contract signing date; lost-request approval date                                                                                                                                                                              |
| Currency      | %                                                                                                                                                                                                                              |
| VAT           | Not applicable                                                                                                                                                                                                                 |
| Rounding      | 1 decimal                                                                                                                                                                                                                      |
| Owner         | Sales Manager                                                                                                                                                                                                                  |

## Projects by health · المشاريع حسب الحالة

|               |                                                                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formula       | Count of projects not completed, split by health: approved progress against planned progress (start to planned finish); more than 8 points behind is at risk, more than 18 delayed. |
| Sources       | projects, projects.progressSubmissions                                                                                                                                              |
| Status filter | Open: every status except completed. Completed counted apart                                                                                                                        |
| Date field    | Project start and planned finish dates, today                                                                                                                                       |
| Currency      | Count                                                                                                                                                                               |
| VAT           | Not applicable                                                                                                                                                                      |
| Rounding      | Whole projects                                                                                                                                                                      |
| Owner         | Projects Manager                                                                                                                                                                    |

## Delay days · أيام التأخير

|               |                                                                   |
| ------------- | ----------------------------------------------------------------- |
| Formula       | Per open project: max(0, today − planned finish) in days; summed. |
| Sources       | projects                                                          |
| Status filter | Open projects (not completed)                                     |
| Date field    | Planned finish date (project end date)                            |
| Currency      | Days                                                              |
| VAT           | Not applicable                                                    |
| Rounding      | Whole days                                                        |
| Owner         | Projects Manager                                                  |

## Forecast finish · موعد الانتهاء المتوقع

|               |                                                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Formula       | Start date + elapsed days ÷ approved progress (the pace so far), never before today. Not started: the planned finish. Started with no progress: no forecast. |
| Sources       | projects, projects.progressSubmissions                                                                                                                       |
| Status filter | Open projects (not completed)                                                                                                                                |
| Date field    | Project start date, today                                                                                                                                    |
| Currency      | Date                                                                                                                                                         |
| VAT           | Not applicable                                                                                                                                               |
| Rounding      | Whole days                                                                                                                                                   |
| Owner         | Projects Manager                                                                                                                                             |

## Forecast cost at completion · التكلفة المتوقعة عند الانتهاء

|               |                                                                                                                                                                                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formula       | Per cost code (CC-100 materials, CC-200 labour, CC-300 other): actual cost + max(code budget × (1 − approved progress), committed cost on that code); summed. Committed cost: remaining value of approved, undelivered purchase orders (materials). |
| Sources       | projects.budget, cost_postings, purchase_orders                                                                                                                                                                                                     |
| Status filter | Open projects; approved variations included in the budget                                                                                                                                                                                           |
| Date field    | To date                                                                                                                                                                                                                                             |
| Currency      | AED (company currency)                                                                                                                                                                                                                              |
| VAT           | Excluding VAT                                                                                                                                                                                                                                       |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                                                                                                                                                                                 |
| Owner         | Project Manager                                                                                                                                                                                                                                     |

## Project budget variance · انحراف ميزانية المشروع

|               |                                                                                                                                                                               |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formula       | Actual cost + committed cost − approved budget (baseline + approved variations). Committed: remaining value of approved, undelivered purchase orders. Positive is an overrun. |
| Sources       | projects.budget, cost_postings, purchase_orders                                                                                                                               |
| Status filter | Open projects; approved variations included in the budget                                                                                                                     |
| Date field    | To date                                                                                                                                                                       |
| Currency      | AED (company currency)                                                                                                                                                        |
| VAT           | Excluding VAT                                                                                                                                                                 |
| Rounding      | Stored to 2 decimals; shown rounded to whole AED (compact on cards)                                                                                                           |
| Owner         | Project Manager                                                                                                                                                               |

## SLA compliance % · نسبة الالتزام بمستوى الخدمة %

|               |                                                                                                                                                                                   |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formula       | Service tickets resolved within SLA ÷ tickets closed in the period × 100. The SLA set per priority is the first-response time: a ticket met it when answered by its SLA due time. |
| Sources       | tickets                                                                                                                                                                           |
| Status filter | Resolved or closed tickets                                                                                                                                                        |
| Date field    | Resolution date; SLA due time counted in business hours (Asia/Dubai)                                                                                                              |
| Currency      | %                                                                                                                                                                                 |
| VAT           | Not applicable                                                                                                                                                                    |
| Rounding      | 1 decimal                                                                                                                                                                         |
| Owner         | Service Manager                                                                                                                                                                   |
