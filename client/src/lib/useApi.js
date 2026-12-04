import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import api, { errorMessage } from "./api";

// GET a url and keep it in state; call reload() after a change
export default function useApi(url, params) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify(params || {});

  const reload = useCallback(() => {
    if (!url) return Promise.resolve();
    setLoading(true);
    return api.get(url, { params })
      .then((r) => setData(r.data))
      .catch((e) => toast.error(errorMessage(e)))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, key]);

  useEffect(() => { reload(); }, [reload]);

  return { data, loading, reload, setData };
}
