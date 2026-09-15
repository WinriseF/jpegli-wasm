"use client";
import { useEffect, useState } from "react";
import { verify } from "../verify";
export default function Page() {
  const [result, setResult] = useState("pending");
  useEffect(() => { verify().then(setResult).catch(error => setResult(String(error))); }, []);
  return <div id="result">{result}</div>;
}
