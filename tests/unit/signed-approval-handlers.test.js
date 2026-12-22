import { describe, expect, it } from 'vitest';
import { approve as approveOutreach, deny as denyOutreach, sendApproved as sendOutreach } from '../../control/tools/outreach.js';
import { approve as approveDelivery, deny as denyDelivery, sendApproved as sendDelivery } from '../../control/tools/client-delivery.js';

describe('signed approval handler enforcement', () => {
  it('blocks outreach approval, denial and send without verified context', async () => {
    await expect(approveOutreach({ messageId: 'msg-1' }, {})).rejects.toMatchObject({ status: 403 });
    await expect(denyOutreach({ messageId: 'msg-1' }, {})).rejects.toMatchObject({ status: 403 });
    await expect(sendOutreach({ messageId: 'msg-1' }, {})).rejects.toMatchObject({ status: 403 });
  });

  it('blocks client delivery approval, denial and send without verified context', async () => {
    await expect(approveDelivery({ deliveryId: 'delivery-1' }, {})).rejects.toMatchObject({ status: 403 });
    await expect(denyDelivery({ deliveryId: 'delivery-1' }, {})).rejects.toMatchObject({ status: 403 });
    await expect(sendDelivery({ deliveryId: 'delivery-1' }, {})).rejects.toMatchObject({ status: 403 });
  });
});
