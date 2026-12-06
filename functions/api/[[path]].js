import { handleApi } from "../../src/api/router.js";

export const onRequest = (context) => handleApi(context.request, context.env);
