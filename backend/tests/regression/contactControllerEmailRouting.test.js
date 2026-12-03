import { jest } from "@jest/globals";

const create = jest.fn();
const deliver = jest.fn();
const logInfo = jest.fn();
const logError = jest.fn();

jest.unstable_mockModule("../../models/Contact.js", () => ({
  default: { create },
}));

jest.unstable_mockModule("../../services/communicationGateway.service.js", () => ({
  deliver,
}));

jest.unstable_mockModule("../../utils/logger.js", () => ({
  logInfo,
  logError,
}));

const { submitContact } = await import("../../controllers/contactController.js");

const response = () => {
  const res = { statusCode: 200, body: undefined };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

describe("contact controller email routing", () => {
  const originalAdminEmail = process.env.ADMIN_EMAIL;
  const originalEmailFrom = process.env.EMAIL_FROM;
  const originalBrevoFromEmail = process.env.BREVO_FROM_EMAIL;

  beforeEach(() => {
    jest.clearAllMocks();
    create.mockResolvedValue({ _id: "contact-1" });
    deliver.mockResolvedValue({ status: "sent" });
    delete process.env.ADMIN_EMAIL;
    process.env.EMAIL_FROM = "no-reply@kayard.co.ke";
    process.env.BREVO_FROM_EMAIL = "no-reply@kayard.co.ke";
  });

  afterAll(() => {
    if (originalAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = originalAdminEmail;

    if (originalEmailFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = originalEmailFrom;

    if (originalBrevoFromEmail === undefined) delete process.env.BREVO_FROM_EMAIL;
    else process.env.BREVO_FROM_EMAIL = originalBrevoFromEmail;
  });

  const request = {
    body: {
      name: "Test Customer",
      email: "customer@example.test",
      subject: "Vehicle enquiry",
      message: "I would like more information.",
    },
  };

  test("saves contact and does not send to the platform sender when ADMIN_EMAIL is unset", async () => {
    const res = response();

    await submitContact(request, res);

    expect(create).toHaveBeenCalledWith(request.body);
    expect(deliver).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      success: true,
      message: "Message received. We'll get back to you soon.",
    });
  });

  test("sends notification to explicitly configured ADMIN_EMAIL", async () => {
    process.env.ADMIN_EMAIL = "configured-recipient@example.test";
    const res = response();

    await submitContact(request, res);

    expect(create).toHaveBeenCalledTimes(1);
    expect(deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: "email",
        eventType: "support.contact_form",
        recipient: "configured-recipient@example.test",
      }),
    );
    expect(res.statusCode).toBe(200);
  });

  test("does not save or send when required contact fields are missing", async () => {
    const res = response();

    await submitContact({ body: { name: "Test Customer" } }, res);

    expect(res.statusCode).toBe(400);
    expect(create).not.toHaveBeenCalled();
    expect(deliver).not.toHaveBeenCalled();
  });
});