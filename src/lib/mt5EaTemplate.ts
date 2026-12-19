/**
 * Ready-to-compile MetaTrader 5 Expert Advisor (MeridianBridge.mq5).
 * Shared by both the client-side Blob download / copy button and the server
 * /api/broker/mt5/ea route so the user always receives pure MQL5 source code.
 */
export const MERIDIAN_BRIDGE_MQ5 = `//+------------------------------------------------------------------+
//|                                               MeridianBridge.mq5 |
//|                     Free Exness MT5 Bridge for Meridian Signal   |
//|                 Uses native HTTPS WebRequest (no DLLs required)  |
//+------------------------------------------------------------------+
#property copyright "Meridian Signal"
#property version   "1.00"
#property description "Syncs live Exness MT5 account & positions to Meridian Signal and executes confirmed orders."

#include <Trade\\Trade.mqh>

input string InpServerUrl       = "https://YOUR-MERIDIAN-URL";  // Meridian Signal URL (no trailing slash)
input string InpBridgeSecret    = "";                           // Must match MT5_BRIDGE_SECRET in Settings -> Secrets
input string InpSymbolSuffix    = "";                           // Optional Exness suffix (e.g. "m" for Standard/Demo)
input int    InpSyncIntervalSec = 3;                            // Sync interval in seconds (min 2)
input ulong  InpMagicNumber     = 20261219;                     // Magic number for bridge orders
input int    InpSlippagePoints  = 30;                           // Max deviation in points

CTrade g_trade;
string g_baseUrl = "";

//+------------------------------------------------------------------+
//| Escape a string safely for JSON output                           |
//+------------------------------------------------------------------+
string EscapeJson(const string value)
{
   string out = value;
   StringReplace(out, "\\\\", "\\\\\\\\");
   StringReplace(out, "\\"", "\\\\\\"");
   StringReplace(out, "\\r", " ");
   StringReplace(out, "\\n", " ");
   StringReplace(out, "\\t", " ");
   return out;
}

//+------------------------------------------------------------------+
//| Format MQL5 datetime as ISO-8601 UTC string                      |
//+------------------------------------------------------------------+
string FormatIsoUtc(const datetime dt)
{
   string s = TimeToString(dt, TIME_DATE | TIME_SECONDS);
   StringReplace(s, ".", "-");
   StringReplace(s, " ", "T");
   return s + "Z";
}

//+------------------------------------------------------------------+
//| Extract a JSON string value by key from a flat JSON object       |
//+------------------------------------------------------------------+
string JsonGetString(const string json, const string key, const string fallback = "")
{
   string needle = "\\"" + key + "\\"";
   int k = StringFind(json, needle);
   if(k < 0) return fallback;
   int colon = StringFind(json, ":", k + StringLen(needle));
   if(colon < 0) return fallback;
   int i = colon + 1;
   int len = StringLen(json);
   while(i < len && (StringGetCharacter(json, i) == ' ' || StringGetCharacter(json, i) == '\\t' || StringGetCharacter(json, i) == '\\r' || StringGetCharacter(json, i) == '\\n'))
      i++;
   if(i >= len || StringGetCharacter(json, i) != '"') return fallback;
   i++;
   string out = "";
   while(i < len)
   {
      ushort ch = StringGetCharacter(json, i);
      if(ch == '\\\\' && i + 1 < len)
      {
         out += ShortToString(StringGetCharacter(json, i + 1));
         i += 2;
         continue;
      }
      if(ch == '"') break;
      out += ShortToString(ch);
      i++;
   }
   return out;
}

//+------------------------------------------------------------------+
//| Extract a JSON numeric value by key from a flat JSON object      |
//+------------------------------------------------------------------+
double JsonGetDouble(const string json, const string key, const double fallback = 0.0)
{
   string needle = "\\"" + key + "\\"";
   int k = StringFind(json, needle);
   if(k < 0) return fallback;
   int colon = StringFind(json, ":", k + StringLen(needle));
   if(colon < 0) return fallback;
   int i = colon + 1;
   int len = StringLen(json);
   while(i < len && (StringGetCharacter(json, i) == ' ' || StringGetCharacter(json, i) == '\\t' || StringGetCharacter(json, i) == '\\r' || StringGetCharacter(json, i) == '\\n'))
      i++;
   if(i >= len) return fallback;
   if(StringSubstr(json, i, 4) == "null") return fallback;
   int start = i;
   while(i < len)
   {
      ushort ch = StringGetCharacter(json, i);
      if((ch >= '0' && ch <= '9') || ch == '.' || ch == '-' || ch == '+' || ch == 'e' || ch == 'E')
         i++;
      else
         break;
   }
   if(i == start) return fallback;
   return StringToDouble(StringSubstr(json, start, i - start));
}

//+------------------------------------------------------------------+
//| Resolve Exness MT5 symbol name (handles optional "m" / "c" etc.) |
//+------------------------------------------------------------------+
string ResolveSymbol(const string requested)
{
   if(SymbolSelect(requested, true))
      return requested;
   if(InpSymbolSuffix != "" && SymbolSelect(requested + InpSymbolSuffix, true))
      return requested + InpSymbolSuffix;
   if(SymbolSelect(requested + "m", true))
      return requested + "m";
   if(SymbolSelect(requested + "c", true))
      return requested + "c";
   return "";
}

//+------------------------------------------------------------------+
//| Select compatible filling mode for the resolved symbol           |
//+------------------------------------------------------------------+
void ApplyFillingMode(const string symbol)
{
   long mode = SymbolInfoInteger(symbol, SYMBOL_FILLING_MODE);
   if((mode & SYMBOL_FILLING_FOK) == SYMBOL_FILLING_FOK)
      g_trade.SetTypeFilling(ORDER_FILLING_FOK);
   else if((mode & SYMBOL_FILLING_IOC) == SYMBOL_FILLING_IOC)
      g_trade.SetTypeFilling(ORDER_FILLING_IOC);
   else
      g_trade.SetTypeFilling(ORDER_FILLING_RETURN);
}

//+------------------------------------------------------------------+
//| Normalize volume to broker step & min/max constraints            |
//+------------------------------------------------------------------+
double NormalizeLot(const string symbol, const double requested)
{
   double minVol  = SymbolInfoDouble(symbol, SYMBOL_VOLUME_MIN);
   double maxVol  = SymbolInfoDouble(symbol, SYMBOL_VOLUME_MAX);
   double stepVol = SymbolInfoDouble(symbol, SYMBOL_VOLUME_STEP);
   if(stepVol <= 0.0) stepVol = 0.01;
   double v = MathFloor((requested + 1e-9) / stepVol) * stepVol;
   if(v < minVol) v = minVol;
   if(v > maxVol) v = maxVol;
   int digits = 2;
   if(stepVol >= 1.0) digits = 0;
   else if(stepVol >= 0.1) digits = 1;
   else if(stepVol < 0.01) digits = 3;
   return NormalizeDouble(v, digits);
}

//+------------------------------------------------------------------+
//| Perform HTTPS JSON POST request to Meridian Signal               |
//+------------------------------------------------------------------+
int PostJson(const string path, const string body, string &response)
{
   char postData[];
   char resultData[];
   string resultHeaders = "";
   int copied = StringToCharArray(body, postData, 0, WHOLE_ARRAY, CP_UTF8);
   if(copied > 1)
      ArrayResize(postData, copied - 1);

   string headers = "Content-Type: application/json\\r\\nX-Bridge-Secret: " + InpBridgeSecret + "\\r\\n";
   string url = g_baseUrl + path;

   ResetLastError();
   int status = WebRequest("POST", url, headers, 5000, postData, resultData, resultHeaders);
   if(status == -1)
   {
      int err = GetLastError();
      if(err == 4014)
         Print("[MeridianBridge] Add this URL to MT5 Tools -> Options -> Expert Advisors -> Allow WebRequest: ", g_baseUrl);
      else
         Print("[MeridianBridge] WebRequest failed (error ", err, ") for ", url);
      return -1;
   }
   response = CharArrayToString(resultData, 0, WHOLE_ARRAY, CP_UTF8);
   return status;
}

//+------------------------------------------------------------------+
//| Send order execution acknowledgement back to Meridian Signal     |
//+------------------------------------------------------------------+
void SendAck(const string orderId, const bool ok, const ulong ticket, const uint retcode, const string message)
{
   string payload = "{"
      + "\\"orderId\\":\\"" + EscapeJson(orderId) + "\\","
      + "\\"ok\\":" + (ok ? "true" : "false") + ","
      + "\\"ticket\\":\\"" + (ticket > 0 ? IntegerToString((long)ticket) : "") + "\\","
      + "\\"retcode\\":" + IntegerToString((long)retcode) + ","
      + "\\"message\\":\\"" + EscapeJson(message) + "\\""
      + "}";
   string resp = "";
   PostJson("/api/broker/mt5/ack", payload, resp);
}

//+------------------------------------------------------------------+
//| Execute a single queued order object from the server response    |
//+------------------------------------------------------------------+
void ExecuteOrderObject(const string obj)
{
   string orderId = JsonGetString(obj, "id");
   string reqSym  = JsonGetString(obj, "symbol");
   string side    = JsonGetString(obj, "side");
   double reqVol  = JsonGetDouble(obj, "volume", 0.01);
   double reqSl   = JsonGetDouble(obj, "stopLoss", 0.0);
   double reqTp   = JsonGetDouble(obj, "takeProfit", 0.0);

   if(orderId == "" || reqSym == "" || (side != "BUY" && side != "SELL"))
   {
      if(orderId != "") SendAck(orderId, false, 0, 0, "Invalid order parameters received from server.");
      return;
   }

   string symbol = ResolveSymbol(reqSym);
   if(symbol == "")
   {
      SendAck(orderId, false, 0, 10014, "Symbol not found in Exness MT5 Market Watch: " + reqSym + " (check InpSymbolSuffix, e.g. m).");
      return;
   }

   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !AccountInfoInteger(ACCOUNT_TRADE_EXPERT))
   {
      SendAck(orderId, false, 0, 10027, "Enable Algo Trading in MT5 toolbar and EA Common tab.");
      return;
   }

   ApplyFillingMode(symbol);
   int digits = (int)SymbolInfoInteger(symbol, SYMBOL_DIGITS);
   double volume = NormalizeLot(symbol, reqVol);
   double sl = reqSl > 0.0 ? NormalizeDouble(reqSl, digits) : 0.0;
   double tp = reqTp > 0.0 ? NormalizeDouble(reqTp, digits) : 0.0;

   bool sent = false;
   if(side == "BUY")
      sent = g_trade.Buy(volume, symbol, 0.0, sl, tp, "Meridian Signal");
   else
      sent = g_trade.Sell(volume, symbol, 0.0, sl, tp, "Meridian Signal");

   uint retcode = g_trade.ResultRetcode();
   ulong ticket = g_trade.ResultOrder();
   bool ok = sent && (retcode == TRADE_RETCODE_DONE || retcode == TRADE_RETCODE_PLACED);
   string msg = ok
      ? ("Executed " + side + " " + DoubleToString(volume, 2) + " " + symbol)
      : ("MT5 rejected (" + IntegerToString((long)retcode) + "): " + g_trade.ResultRetcodeDescription());

   Print("[MeridianBridge] ", msg);
   SendAck(orderId, ok, ticket, retcode, msg);
}

//+------------------------------------------------------------------+
//| Parse and process all objects inside the "orders":[...] array    |
//+------------------------------------------------------------------+
void ProcessOrdersFromResponse(const string response)
{
   int keyPos = StringFind(response, "\\"orders\\"");
   if(keyPos < 0) return;
   int arrStart = StringFind(response, "[", keyPos);
   if(arrStart < 0) return;
   int arrEnd = StringFind(response, "]", arrStart);
   if(arrEnd < 0 || arrEnd <= arrStart + 1) return;

   int cursor = arrStart + 1;
   while(cursor < arrEnd)
   {
      int objStart = StringFind(response, "{", cursor);
      if(objStart < 0 || objStart >= arrEnd) break;
      int objEnd = StringFind(response, "}", objStart);
      if(objEnd < 0 || objEnd > arrEnd) break;
      string obj = StringSubstr(response, objStart, objEnd - objStart + 1);
      ExecuteOrderObject(obj);
      cursor = objEnd + 1;
   }
}

//+------------------------------------------------------------------+
//| Build and post account + positions snapshot                      |
//+------------------------------------------------------------------+
void SyncOnce()
{
   long login       = AccountInfoInteger(ACCOUNT_LOGIN);
   long leverage    = AccountInfoInteger(ACCOUNT_LEVERAGE);
   bool tradeOk     = TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) &&
                      AccountInfoInteger(ACCOUNT_TRADE_ALLOWED) &&
                      AccountInfoInteger(ACCOUNT_TRADE_EXPERT);
   string name      = AccountInfoString(ACCOUNT_NAME);
   string server    = AccountInfoString(ACCOUNT_SERVER);
   string currency  = AccountInfoString(ACCOUNT_CURRENCY);
   double balance   = AccountInfoDouble(ACCOUNT_BALANCE);
   double equity    = AccountInfoDouble(ACCOUNT_EQUITY);
   double margin    = AccountInfoDouble(ACCOUNT_MARGIN);
   double freeMarg  = AccountInfoDouble(ACCOUNT_MARGIN_FREE);
   double margLvl   = AccountInfoDouble(ACCOUNT_MARGIN_LEVEL);

   string posJson = "[";
   int total = PositionsTotal();
   bool first = true;
   for(int i = 0; i < total; i++)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if(!first) posJson += ",";
      first = false;

      string sym    = PositionGetString(POSITION_SYMBOL);
      long ptype    = PositionGetInteger(POSITION_TYPE);
      double vol    = PositionGetDouble(POSITION_VOLUME);
      double openP  = PositionGetDouble(POSITION_PRICE_OPEN);
      double currP  = PositionGetDouble(POSITION_PRICE_CURRENT);
      double sl     = PositionGetDouble(POSITION_SL);
      double tp     = PositionGetDouble(POSITION_TP);
      double profit = PositionGetDouble(POSITION_PROFIT);
      datetime ot   = (datetime)PositionGetInteger(POSITION_TIME);

      posJson += "{"
         + "\\"id\\":\\"" + IntegerToString((long)ticket) + "\\","
         + "\\"symbol\\":\\"" + EscapeJson(sym) + "\\","
         + "\\"type\\":\\"" + (ptype == POSITION_TYPE_SELL ? "SELL" : "BUY") + "\\","
         + "\\"volume\\":" + DoubleToString(vol, 2) + ","
         + "\\"openPrice\\":" + DoubleToString(openP, 5) + ","
         + "\\"currentPrice\\":" + DoubleToString(currP, 5) + ","
         + "\\"stopLoss\\":" + (sl > 0.0 ? DoubleToString(sl, 5) : "null") + ","
         + "\\"takeProfit\\":" + (tp > 0.0 ? DoubleToString(tp, 5) : "null") + ","
         + "\\"profit\\":" + DoubleToString(profit, 2) + ","
         + "\\"openTime\\":\\"" + FormatIsoUtc(ot) + "\\""
         + "}";
   }
   posJson += "]";

   string body = "{"
      + "\\"account\\":{"
      + "\\"login\\":" + IntegerToString(login) + ","
      + "\\"name\\":\\"" + EscapeJson(name) + "\\","
      + "\\"server\\":\\"" + EscapeJson(server) + "\\","
      + "\\"platform\\":\\"MT5\\","
      + "\\"currency\\":\\"" + EscapeJson(currency) + "\\","
      + "\\"balance\\":" + DoubleToString(balance, 2) + ","
      + "\\"equity\\":" + DoubleToString(equity, 2) + ","
      + "\\"margin\\":" + DoubleToString(margin, 2) + ","
      + "\\"freeMargin\\":" + DoubleToString(freeMarg, 2) + ","
      + "\\"marginLevel\\":" + (margLvl > 0.0 ? DoubleToString(margLvl, 2) : "null") + ","
      + "\\"leverage\\":" + IntegerToString(leverage) + ","
      + "\\"tradeAllowed\\":" + (tradeOk ? "true" : "false")
      + "},"
      + "\\"positions\\":" + posJson
      + "}";

   string response = "";
   int status = PostJson("/api/broker/mt5/sync", body, response);
   if(status == 200)
   {
      Comment("MeridianBridge: Connected to " + g_baseUrl);
      ProcessOrdersFromResponse(response);
   }
   else if(status == 401 || status == 403)
   {
      Comment("MeridianBridge: Invalid InpBridgeSecret (check MT5_BRIDGE_SECRET)");
      Print("[MeridianBridge] Auth rejected (HTTP ", status, "). Verify InpBridgeSecret matches MT5_BRIDGE_SECRET.");
   }
   else if(status > 0)
   {
      Comment("MeridianBridge: HTTP " + IntegerToString(status));
   }
}

//+------------------------------------------------------------------+
//| Expert initialization                                            |
//+------------------------------------------------------------------+
int OnInit()
{
   g_baseUrl = InpServerUrl;
   StringTrimLeft(g_baseUrl);
   StringTrimRight(g_baseUrl);
   while(StringLen(g_baseUrl) > 0 && StringSubstr(g_baseUrl, StringLen(g_baseUrl) - 1, 1) == "/")
      g_baseUrl = StringSubstr(g_baseUrl, 0, StringLen(g_baseUrl) - 1);

   if(StringFind(g_baseUrl, "https://") != 0 && StringFind(g_baseUrl, "http://") != 0)
   {
      Print("[MeridianBridge] ERROR: Set InpServerUrl to your Meridian Signal URL (starting with https://).");
      return(INIT_PARAMETERS_INCORRECT);
   }
   if(StringLen(InpBridgeSecret) < 8)
   {
      Print("[MeridianBridge] ERROR: Set InpBridgeSecret to match MT5_BRIDGE_SECRET in Meridian Signal Secrets.");
      return(INIT_PARAMETERS_INCORRECT);
   }

   g_trade.SetExpertMagicNumber(InpMagicNumber);
   g_trade.SetDeviationInPoints(InpSlippagePoints);

   int interval = MathMax(2, InpSyncIntervalSec);
   EventSetTimer(interval);
   Print("[MeridianBridge] Initialized. Syncing every ", interval, "s to ", g_baseUrl);
   SyncOnce();
   return(INIT_SUCCEEDED);
}

//+------------------------------------------------------------------+
//| Expert deinitialization                                          |
//+------------------------------------------------------------------+
void OnDeinit(const int reason)
{
   EventKillTimer();
   Comment("");
}

//+------------------------------------------------------------------+
//| Timer event                                                      |
//+------------------------------------------------------------------+
void OnTimer()
{
   SyncOnce();
}
//+------------------------------------------------------------------+
`;
