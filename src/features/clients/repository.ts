import type { Client } from '../../types/domain';
import type { ClientRecords } from '../../data/clientRecords';
import { apiClient, createRepository, read, write } from '../../lib/api';
import { clientKeys, contractKeys, leadKeys } from '../../lib/api/queryKeys';
import type { ClientDetails } from './engine';

export type Client360 = ClientRecords & { client: Client };

export const clientsContract = {
  list: read<Client[]>('/clients'),
  get360: read<Client360, { id: string }>('/clients/:id'),
  /** Name, main contact, phone, email, B2C / B2B and city; carried to the client's open leads. */
  update: write<Client, { id: string } & ClientDetails>('PATCH', '/clients/:id', [
    clientKeys.all,
    leadKeys.all,
    contractKeys.all
  ])
};

export const clientsRepository = createRepository(clientsContract, apiClient, 'clients');
