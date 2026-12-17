import { clientsContract } from '../features/clients/repository';
import { financeContract } from '../features/finance/repository';
import { hrContract } from '../features/hr/repository';
import { insightsContract } from '../features/insights/repository';
import { marketingContract } from '../features/marketing/repository';
import { presalesContract } from '../features/presales/repository';
import { procurementContract } from '../features/procurement/repository';
import { projectsContract } from '../features/projects/repository';
import { salesContract } from '../features/sales/repository';
import { serviceContract } from '../features/service/repository';
import { storeContract } from '../features/store/repository';
import { technicalContract } from '../features/technical/repository';
import { workflowContract } from '../features/workflow/repository';
import { workspaceContract } from '../features/workspace/repository';
import { portalContract } from '../features/portal/repository';
import { accountingContract } from '../features/accounting/repository';
import { accountingMock } from './accountingMock';
import { aiContract } from '../features/ai/repository';
import { aiMock } from './aiMock';
import { securityContract } from '../features/security/repository';
import { securityMock } from './securityMock';
import { migrationContract } from '../features/migration/repository';
import { migrationMock } from './migrationMock';
import { portalMock } from './portalMock';
import { financeMock, hrMock, insightsMock, serviceMock, workspaceMock } from './backofficeMock';
import { createHandlers } from './createHandlers';
import { procurementMock, projectsMock, storeMock, technicalMock } from './operationsMock';
import { clientsMock, marketingMock, presalesMock, salesMock, workflowMock } from './salesMock';
import { seedCaseStudy } from './caseStudy';
import { seedDemoLinks } from './demoLinks';
import { seedDepreciation } from '../features/fixedAssets/engine';
import { authHandlers } from './authMock';
import { contractingContract } from '../features/contracting/repository';
import { contractingMock } from './contractingMock';
import { siteContract } from '../features/site/repository';
import { siteMock } from './siteMock';

seedCaseStudy();
seedDemoLinks();
seedDepreciation();

export const handlers = [
  ...authHandlers,
  ...createHandlers(salesContract, salesMock, { domain: 'sales' }),
  ...createHandlers(presalesContract, presalesMock, { domain: 'presales' }),
  ...createHandlers(marketingContract, marketingMock, { domain: 'marketing' }),
  ...createHandlers(clientsContract, clientsMock, { domain: 'clients' }),
  ...createHandlers(workflowContract, workflowMock, { domain: 'workflow' }),
  ...createHandlers(projectsContract, projectsMock, { domain: 'projects' }),
  ...createHandlers(technicalContract, technicalMock, { domain: 'technical' }),
  ...createHandlers(procurementContract, procurementMock, { domain: 'procurement' }),
  ...createHandlers(storeContract, storeMock, { domain: 'store' }),
  ...createHandlers(financeContract, financeMock, { domain: 'finance' }),
  ...createHandlers(accountingContract, accountingMock, { domain: 'accounting' }),
  ...createHandlers(hrContract, hrMock, { domain: 'hr' }),
  ...createHandlers(serviceContract, serviceMock, { domain: 'service' }),
  ...createHandlers(insightsContract, insightsMock, { domain: 'insights' }),
  ...createHandlers(workspaceContract, workspaceMock, { domain: 'workspace' }),
  ...createHandlers(aiContract, aiMock, { domain: 'ai' }),
  ...createHandlers(securityContract, securityMock, { domain: 'security' }),
  ...createHandlers(migrationContract, migrationMock, { domain: 'migration' }),
  ...createHandlers(contractingContract, contractingMock, { domain: 'contracting' }),
  ...createHandlers(siteContract, siteMock, { domain: 'site' }),
  ...createHandlers(portalContract, portalMock, { access: 'public' })
];
