import { verify } from "./verify";
verify().then(result => { document.querySelector("#result")!.textContent = result; })
  .catch(error => { document.querySelector("#result")!.textContent = String(error); });
