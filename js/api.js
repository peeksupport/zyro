/* Zyro Store API client */
(function () {
  "use strict";

  var TOKEN_KEY = "zyro_jwt";

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch (e) {
      return "";
    }
  }

  function setToken(t) {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch (e) {}
  }

  async function request(path, options) {
    options = options || {};
    var headers = Object.assign({ Accept: "application/json" }, options.headers || {});
    if (options.body && typeof options.body === "object") {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(options.body);
    }
    var token = getToken();
    if (token) headers.Authorization = "Bearer " + token;

    var res = await fetch("/api" + path, Object.assign({}, options, { headers: headers, credentials: "same-origin" }));
    var data = null;
    try {
      data = await res.json();
    } catch (e) {
      data = {};
    }
    if (!res.ok) {
      var err = new Error((data && data.error) || "Error de red");
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  window.ZyroAPI = {
    getToken: getToken,
    setToken: setToken,
    products: function () {
      return request("/products");
    },
    product: function (id) {
      return request("/products/" + encodeURIComponent(id));
    },
    register: function (payload) {
      return request("/auth/register", { method: "POST", body: payload }).then(function (d) {
        if (d.token) setToken(d.token);
        return d;
      });
    },
    login: function (payload) {
      return request("/auth/login", { method: "POST", body: payload }).then(function (d) {
        if (d.token) setToken(d.token);
        return d;
      });
    },
    logout: function () {
      setToken("");
      return request("/auth/logout", { method: "POST" }).catch(function () {});
    },
    me: function () {
      return request("/auth/me");
    },
    createOrder: function (items) {
      return request("/orders", { method: "POST", body: { items: items } });
    },
    myOrders: function () {
      return request("/orders/mine");
    },
    adminStats: function () {
      return request("/admin/stats");
    },
    adminOrders: function () {
      return request("/admin/orders");
    },
    adminSetOrder: function (id, status) {
      return request("/admin/orders/" + encodeURIComponent(id), {
        method: "PATCH",
        body: { status: status },
      });
    },
  };
})();
