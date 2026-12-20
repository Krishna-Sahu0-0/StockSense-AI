import { earningsWorkflows } from '@/lib/inngest/earnings';
import { alertWorkflows } from '@/lib/inngest/alerts';
import { reconcilePendingWelcomes } from '@/lib/inngest/welcome';
import {serve} from "inngest/next";
import {inngest} from "@/lib/inngest/client";
import {sendDailyNewsSummary, sendSignUpEmail} from "@/lib/inngest/functions";

export const runtime = 'nodejs';

export const { GET, POST, PUT } = serve({
    client: inngest,
    functions: [sendSignUpEmail, sendDailyNewsSummary, reconcilePendingWelcomes, ...alertWorkflows, ...earningsWorkflows],
})
