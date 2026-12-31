import type { Metadata } from 'next';
import BulkRequestClient from './BulkRequestClient';
export const metadata: Metadata = { title: 'Request Bulk LPG | OGas', description: 'Request commercial LPG sourcing and supplier quotations through OGas.' };
export default function BulkRequestPage() { return <BulkRequestClient />; }
