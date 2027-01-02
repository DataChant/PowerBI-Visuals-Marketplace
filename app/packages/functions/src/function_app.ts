import { UserDataFunctions, AudienceType, type RayfinContext } from '@microsoft/fabric-user-data-functions';
import { bipixieUsage } from './bipixieUsage.js';

const udf = new UserDataFunctions();

// BI Pixie's usage function: the Pixies on the app's page send their batches
// here, and it writes them to the BI Pixie account's lakehouse.
// https://bipixie.com/docs/cloud/fabric-apps/
udf.func('bipixieUsage', async (ctx: RayfinContext<Record<string, never>, AudienceType.Storage>, batch: string) => bipixieUsage(ctx, batch), []);
