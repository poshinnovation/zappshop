/** Razorpay sends the customer here after paying. The bill is made by the webhook. */
export function GET() {
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Paid</title></head>
<body style="font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0;background:#fdf2f8;color:#1e293b;text-align:center">
<div><div style="font-size:64px">✅</div><h1>Thank you!</h1><p>Your payment is done. You can go back to the menu page now.</p>
<button onclick="history.go(-2)" style="padding:12px 20px;border-radius:12px;border:0;background:#9333ea;color:#fff;font-weight:700">Back</button></div></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}
